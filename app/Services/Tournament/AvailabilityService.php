<?php

namespace App\Services\Tournament;

use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Restricciones horarias de una inscripción: momentos en que la pareja NO puede jugar.
 * Cada una es {date: 'Y-m-d', from: 'H:i'|null, to: 'H:i'|null}; from y to nulos = todo el día.
 */
class AvailabilityService
{
    public const MAX_ITEMS = 20;

    /** Modo «simple»: AM = antes de esta hora, PM = desde esta hora. */
    public const NOON = '12:00';

    protected const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

    /**
     * Limpia y valida la lista que llega de un formulario: sólo días del torneo, horas HH:MM, sin duplicados.
     *
     * @return list<array{date:string, from:?string, to:?string}>
     */
    public function normalize(Tournament $tournament, ?array $items): array
    {
        $days = $tournament->days();
        $out = [];
        foreach ($items ?? [] as $item) {
            if (! is_array($item) || blank($item['date'] ?? null)) {
                continue;
            }
            $date = (string) $item['date'];
            if (! in_array($date, $days, true)) {
                throw new BusinessRuleException('Las restricciones horarias sólo pueden ser para los días del torneo.');
            }
            $from = $this->time($item['from'] ?? null);
            $to = $this->time($item['to'] ?? null);
            if ($from && $to && $from >= $to) {
                throw new BusinessRuleException('En la restricción del '.$this->dayLabel($date).', la hora «hasta» debe ser posterior a «desde».');
            }
            $out[$date.'|'.$from.'|'.$to] = ['date' => $date, 'from' => $from, 'to' => $to];
        }
        if (count($out) > self::MAX_ITEMS) {
            throw new BusinessRuleException('Indica como máximo '.self::MAX_ITEMS.' restricciones horarias.');
        }
        $out = array_values($out);
        usort($out, fn ($a, $b) => [$a['date'], $a['from'] ?? ''] <=> [$b['date'], $b['from'] ?? '']);

        return $out;
    }

    /**
     * Lo que puede marcar el propio jugador, con los límites del torneo: en modo «simple» sólo AM o PM (una por día), y nada
     * que llegue más allá de `unavailability_until`. Lo que ya tenía la inscripción (p. ej. puesto por el club) se conserva.
     *
     * @return list<array{date:string, from:?string, to:?string}>
     */
    public function normalizeForPlayer(Tournament $tournament, ?array $items, ?array $current = null): array
    {
        $list = $this->normalize($tournament, $items);
        $new = array_values(array_filter($list, fn ($i) => ! in_array($i, $current ?? [])));
        $until = $tournament->unavailability_until ? CarbonImmutable::parse($tournament->unavailability_until) : null;
        foreach ($new as $i) {
            if ($tournament->unavailability_mode !== 'flexible') {
                if (! (! $i['from'] && $i['to'] === self::NOON) && ! ($i['from'] === self::NOON && ! $i['to'])) {
                    throw new BusinessRuleException('En este torneo sólo puedes indicar «no puedo AM» o «no puedo PM».');
                }
                if (count(array_filter($list, fn ($x) => $x['date'] === $i['date'])) > 1) {
                    throw new BusinessRuleException('Elige sólo una restricción para el '.$this->dayLabel($i['date']).': AM o PM.');
                }
            }
            $end = $i['to'] ? CarbonImmutable::parse($i['date'].' '.$i['to']) : CarbonImmutable::parse($i['date'])->addDay();
            if ($until && $end->gt($until)) {
                throw new BusinessRuleException('Desde el '.$this->dayLabel($until->toDateString()).' a las '.$until->format('H:i').' no se aceptan restricciones horarias.');
            }
        }

        return $list;
    }

    /** «No puede: jue 18 (todo el día), sáb 20 antes de 12:00». Null si no tiene restricciones. */
    public function describe(?array $items): ?string
    {
        if (! $items) {
            return null;
        }

        return 'No puede: '.collect($items)->map(fn ($i) => $this->describeOne($i))->implode(', ');
    }

    public function describeOne(array $i): string
    {
        $day = $this->dayLabel($i['date']);
        $from = $i['from'] ?? null;
        $to = $i['to'] ?? null;

        return match (true) {
            ! $from && ! $to => "{$day} (todo el día)",
            ! $from => "{$day} antes de {$to}",
            ! $to => "{$day} desde las {$from}",
            default => "{$day} de {$from} a {$to}",
        };
    }

    /** «jue 18» */
    public function dayLabel(string $date): string
    {
        $d = CarbonImmutable::parse($date);

        return self::DAYS[$d->dayOfWeek].' '.$d->day;
    }

    /** ¿El rango [start, end) choca con alguna restricción? Devuelve la restricción que choca o null. */
    public function conflict(?array $items, CarbonInterface $start, CarbonInterface $end): ?array
    {
        foreach ($items ?? [] as $i) {
            $day = CarbonImmutable::parse($i['date'])->startOfDay();
            $from = $i['from'] ? CarbonImmutable::parse($i['date'].' '.$i['from']) : $day;
            $to = $i['to'] ? CarbonImmutable::parse($i['date'].' '.$i['to']) : $day->addDay();
            if ($start->lt($to) && $end->gt($from)) {
                return $i;
            }
        }

        return null;
    }

    /**
     * Restricciones de cada lado de un partido: [1 => [...], 2 => [...]].
     * En americanos individuales (sin inscripción por lado) junta las de cada jugador.
     *
     * @param  array<int, TournamentRegistration>  $byId  inscripciones de la categoría por id
     * @param  array<int, TournamentRegistration>  $byPlayer  inscripciones de la categoría por jugador
     */
    public function forMatch(TournamentMatch $m, array $byId, array $byPlayer): array
    {
        $side = function (int $s) use ($m, $byId, $byPlayer) {
            $regId = $s === 1 ? $m->team1_registration_id : $m->team2_registration_id;
            if ($regId && isset($byId[$regId])) {
                return [$byId[$regId]];
            }
            $regs = [];
            foreach ($m->playerIds($s) as $p) {
                if (isset($byPlayer[$p])) {
                    $regs[$byPlayer[$p]->id] = $byPlayer[$p];
                }
            }

            return array_values($regs);
        };

        return [1 => $side(1), 2 => $side(2)];
    }

    /** El propio jugador cambia sus restricciones: sólo si el torneo lo permite y su categoría no tiene partidos programados. */
    public function updateBySelf(TournamentRegistration $registration, User $player, ?array $items): TournamentRegistration
    {
        if (! in_array($player->id, $registration->playerIds(), true)) {
            throw new BusinessRuleException('Esta inscripción no es tuya.');
        }
        $tournament = $registration->category->tournament;
        if (! $tournament->allow_unavailability) {
            throw new BusinessRuleException('Este torneo no recibe restricciones horarias: si tienes un problema de horario, habla con el club.');
        }
        if (! $registration->isActive() && $registration->status->value !== 'waitlist') {
            throw new BusinessRuleException('Esta inscripción ya no está vigente.');
        }
        $scheduled = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $registration->tournament_category_id)
            ->whereNotNull('scheduled_at')->exists();
        if ($scheduled) {
            throw new BusinessRuleException('Tu categoría ya tiene partidos programados: para cambiar tus restricciones horarias habla con el club.');
        }
        $registration->update(['unavailability' => $this->normalizeForPlayer($tournament, $items, $registration->unavailability) ?: null]);

        return $registration;
    }

    /** El personal cambia las restricciones en cualquier momento (queda en la auditoría). */
    public function updateByStaff(TournamentRegistration $registration, ?array $items): TournamentRegistration
    {
        $tournament = $registration->category->tournament;
        $before = $registration->unavailability;
        $list = $this->normalize($tournament, $items) ?: null;
        $registration->update(['unavailability' => $list]);
        AuditLog::record('registration.unavailability', $registration,
            'Restricciones horarias de '.$registration->fullName().': '.($this->describe($list) ?? 'sin restricciones'),
            ['before' => $before, 'after' => $list]);

        return $registration;
    }

    protected function time(mixed $v): ?string
    {
        if (blank($v)) {
            return null;
        }
        if (! preg_match('/^([01]\d|2[0-3]):([0-5]\d)(:\d\d)?$/', (string) $v, $m)) {
            throw new BusinessRuleException('Escribe las horas de las restricciones como HH:MM.');
        }

        return $m[1].':'.$m[2];
    }
}
