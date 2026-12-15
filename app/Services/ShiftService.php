<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\StaffShift;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Agenda del personal: turnos, cobertura del horario de atención y días trabajados. */
class ShiftService
{
    public function __construct(protected ClubSchedule $schedule) {}

    /** Personas que pueden tomar turnos: el personal activo del club (cualquier perfil con permisos). */
    public function staff(Club $club): Collection
    {
        return $club->members()->wherePivot('active', true)->orderBy('name')->get(['users.id', 'users.name', 'users.phone', 'users.is_superadmin'])
            ->filter(fn (User $u) => ! $u->is_superadmin && $u->isStaff($club))->values();
    }

    /**
     * @param  array{date:string, starts_at:string, ends_at:string, label?:?string, notes?:?string, user_ids:array<int>}  $data
     */
    public function save(Club $club, array $data, User $by, ?StaffShift $shift = null): StaffShift
    {
        $start = StaffShift::toMinutes($data['starts_at']);
        $end = StaffShift::toMinutes($data['ends_at']);
        if ($end <= $start) {
            $end += 24 * 60; // termina al día siguiente (turno de noche)
        }
        $userIds = array_values(array_unique(array_map('intval', $data['user_ids'] ?? [])));
        if (! $userIds) {
            throw new BusinessRuleException('Asigna al menos una persona al turno.');
        }
        $allowed = $this->staff($club)->pluck('id')->all();
        if (array_diff($userIds, $allowed)) {
            throw new BusinessRuleException('Solo se puede asignar personal del club (personas con un perfil de personal).');
        }
        $this->assertNoOverlap($club, $data['date'], $start, $end, $userIds, $shift?->id);

        return DB::transaction(function () use ($club, $data, $by, $shift, $userIds) {
            $shift ??= new StaffShift(['club_id' => $club->id, 'created_by' => $by->id]);
            $shift->fill([
                'date' => $data['date'], 'starts_at' => $data['starts_at'], 'ends_at' => $data['ends_at'],
                'label' => $data['label'] ?? null, 'notes' => $data['notes'] ?? null,
            ])->save();
            // Conserva la marca de asistencia de quienes siguen en el turno.
            $current = $shift->users()->pluck('attended', 'users.id')->all();
            $shift->users()->sync(collect($userIds)->mapWithKeys(fn ($id) => [$id => ['attended' => $current[$id] ?? true]])->all());

            return $shift->load('users');
        });
    }

    public function delete(StaffShift $shift): void
    {
        AuditLog::record('shift.deleted', $shift, 'Turno eliminado: '.$shift->date->format('d/m/Y')." {$shift->starts_at}–{$shift->ends_at}");
        $shift->delete();
    }

    /** Marca si una persona asistió o faltó a su turno (afecta el reporte de días trabajados). */
    public function setAttendance(StaffShift $shift, int $userId, bool $attended): void
    {
        if (! $shift->users()->where('users.id', $userId)->exists()) {
            throw new BusinessRuleException('Esa persona no está en el turno.');
        }
        $shift->users()->updateExistingPivot($userId, ['attended' => $attended]);
        if (! $attended) {
            AuditLog::record('shift.absence', $shift, User::find($userId)?->name.' faltó al turno del '.$shift->date->format('d/m/Y'));
        }
    }

    /** Copia los turnos de la semana anterior a la semana que empieza en $monday (omite los días que ya tienen turnos). */
    public function copyPreviousWeek(Club $club, CarbonImmutable $monday, User $by): int
    {
        $monday = $monday->startOfWeek();
        $source = $this->shifts($club, $monday->subWeek(), $monday->subDay());
        $taken = $this->shifts($club, $monday, $monday->endOfWeek())->map(fn ($s) => $s->date->toDateString())->unique()->all();
        $allowed = $this->staff($club)->pluck('id')->all();

        $n = 0;
        foreach ($source as $s) {
            $date = $s->date->addWeek()->toDateString();
            $users = array_values(array_intersect($s->users->pluck('id')->all(), $allowed));
            if (in_array($date, $taken, true) || ! $users) {
                continue;
            }
            $copy = StaffShift::create(['club_id' => $club->id, 'date' => $date, 'starts_at' => $s->starts_at, 'ends_at' => $s->ends_at,
                'label' => $s->label, 'notes' => $s->notes, 'created_by' => $by->id]);
            $copy->users()->sync($users);
            $n++;
        }

        return $n;
    }

    /** @return Collection<int, StaffShift> */
    public function shifts(Club $club, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return StaffShift::withoutGlobalScopes()->with('users')->where('club_id', $club->id)
            ->whereBetween('date', [$from->startOfDay(), $to->endOfDay()])
            ->orderBy('date')->orderBy('starts_at')->get();
    }

    /**
     * Cobertura de un día: tramos del horario de atención con menos personas de las requeridas.
     *
     * @return array{open: ?array{0:string,1:string}, gaps: array<array{start:string,end:string,people:int}>, covered: bool, required: int}
     */
    public function coverage(Club $club, CarbonImmutable $date, Collection $dayShifts): array
    {
        $required = max(1, (int) $club->setting('min_staff_on_duty'));
        $hours = $this->schedule->hoursFor($club, $date);
        if (! $hours) {
            return ['open' => null, 'gaps' => [], 'covered' => true, 'required' => $required];
        }
        $open = (int) $date->startOfDay()->diffInMinutes($hours[0]);
        $close = (int) $date->startOfDay()->diffInMinutes($hours[1]);

        // Personas presentes en cada tramo: se recorre por puntos de corte.
        $points = [$open, $close];
        foreach ($dayShifts as $s) {
            $points[] = max($open, min($close, $s->startMinute()));
            $points[] = max($open, min($close, $s->endMinute()));
        }
        $points = array_values(array_unique($points));
        sort($points);

        $gaps = [];
        for ($i = 0; $i < count($points) - 1; $i++) {
            [$a, $b] = [$points[$i], $points[$i + 1]];
            if ($b <= $a) {
                continue;
            }
            $people = $dayShifts->filter(fn ($s) => $s->startMinute() <= $a && $s->endMinute() >= $b)
                ->flatMap(fn ($s) => $s->users->filter(fn ($u) => $u->pivot->attended)->pluck('id'))->unique()->count();
            if ($people < $required) {
                $last = end($gaps);
                if ($last && $last['end_min'] === $a && $last['people'] === $people) {
                    $gaps[array_key_last($gaps)]['end_min'] = $b;
                } else {
                    $gaps[] = ['start_min' => $a, 'end_min' => $b, 'people' => $people];
                }
            }
        }

        return [
            'open' => [self::hhmm($open), self::hhmm($close)],
            'gaps' => array_map(fn ($g) => ['start' => self::hhmm($g['start_min']), 'end' => self::hhmm($g['end_min']), 'people' => $g['people']], $gaps),
            'covered' => $gaps === [],
            'required' => $required,
        ];
    }

    /**
     * Días y horas trabajadas por persona en el período (solo turnos con asistencia).
     *
     * @return array<array{user: array, days: int, shifts: int, hours: float, absences: int, dates: array<string>}>
     */
    public function report(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = [];
        foreach ($this->shifts($club, $from, $to) as $s) {
            foreach ($s->users as $u) {
                $rows[$u->id] ??= ['user' => ['id' => $u->id, 'name' => $u->name], 'days' => [], 'shifts' => 0, 'minutes' => 0, 'absences' => 0];
                if (! $u->pivot->attended) {
                    $rows[$u->id]['absences']++;

                    continue;
                }
                $rows[$u->id]['shifts']++;
                $rows[$u->id]['minutes'] += $s->minutes();
                $rows[$u->id]['days'][$s->date->toDateString()] = true;
            }
        }

        return collect($rows)->map(fn ($r) => [
            'user' => $r['user'],
            'days' => count($r['days']),
            'dates' => array_keys($r['days']),
            'shifts' => $r['shifts'],
            'hours' => round($r['minutes'] / 60, 1),
            'absences' => $r['absences'],
        ])->sortByDesc('days')->values()->all();
    }

    protected function assertNoOverlap(Club $club, string $date, int $start, int $end, array $userIds, ?int $ignoreId): void
    {
        $same = StaffShift::withoutGlobalScopes()->with('users')->where('club_id', $club->id)->whereDate('date', $date)
            ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))->get();
        foreach ($same as $s) {
            if ($s->startMinute() < $end && $s->endMinute() > $start) {
                $clash = $s->users->whereIn('id', $userIds)->pluck('name')->all();
                if ($clash) {
                    throw new BusinessRuleException(implode(' y ', $clash).' ya '.(count($clash) > 1 ? 'tienen' : 'tiene')." turno ese día de {$s->starts_at} a {$s->ends_at}.");
                }
            }
        }
    }

    /** Minutos desde la medianoche a «HH:MM»; pasada la medianoche vuelve a contar desde 00:00. */
    public static function hhmm(int $minutes): string
    {
        $m = (($minutes % 1440) + 1440) % 1440;

        return sprintf('%02d:%02d', intdiv($m, 60), $m % 60);
    }
}
