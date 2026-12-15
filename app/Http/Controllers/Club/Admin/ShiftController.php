<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\Permission;
use App\Http\Controllers\Controller;
use App\Models\StaffShift;
use App\Services\ProfileService;
use App\Services\ShiftService;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Agenda semanal de turnos del personal y reporte de días trabajados. */
class ShiftController extends Controller
{
    public function __construct(protected CurrentClub $current, protected ShiftService $shifts) {}

    public function index(Request $request)
    {
        $club = $this->current->get();
        $monday = CarbonImmutable::parse($request->query('semana', today()->toDateString()))->startOfWeek();
        $all = $this->shifts->shifts($club, $monday, $monday->endOfWeek());

        $days = [];
        for ($d = $monday; $d->lte($monday->endOfWeek()); $d = $d->addDay()) {
            $dayShifts = $all->filter(fn ($s) => $s->date->isSameDay($d))->values();
            $days[] = [
                'date' => $d->toDateString(),
                'label' => ucfirst($d->translatedFormat('l j')),
                'is_today' => $d->isToday(),
                'coverage' => $this->shifts->coverage($club, $d, $dayShifts),
                'shifts' => $dayShifts->map(fn (StaffShift $s) => $this->present($s))->all(),
            ];
        }
        $user = $request->user();

        return Inertia::render('admin/shifts/index', [
            'week' => $monday->toDateString(),
            'week_label' => 'Semana del '.$monday->translatedFormat('j \d\e F').' al '.$monday->endOfWeek()->translatedFormat('j \d\e F'),
            'days' => $days,
            'staff' => $this->shifts->staff($club)->map(fn ($u) => ['id' => $u->id, 'name' => $u->name]),
            'can_manage' => $user->hasPermission(Permission::ShiftsManage, $club),
            'can_report' => $user->hasPermission(Permission::ShiftsReport, $club),
            'me' => $user->id,
            // «Agregar personal» abre el alta de personas: exige crear personas y asignar perfiles.
            'add_staff' => $user->hasPermission(Permission::MembersManage, $club) && $user->hasPermission(Permission::MembersProfiles, $club) ? [
                'roles' => app(ProfileService::class)->roleOptions($club),
                'assignable' => app(ProfileService::class)->assignableKeys($club, $user),
            ] : null,
        ]);
    }

    public function store(Request $request)
    {
        $this->shifts->save($this->current->get(), $this->validated($request), $request->user());

        return back()->with('success', 'Turno creado.');
    }

    public function update(Request $request, StaffShift $shift)
    {
        $this->shifts->save($this->current->get(), $this->validated($request), $request->user(), $shift);

        return back()->with('success', 'Turno actualizado.');
    }

    public function destroy(StaffShift $shift)
    {
        $this->shifts->delete($shift);

        return back()->with('success', 'Turno eliminado.');
    }

    public function attendance(Request $request, StaffShift $shift)
    {
        $data = $request->validate(['user_id' => ['required', 'integer'], 'attended' => ['required', 'boolean']]);
        $this->shifts->setAttendance($shift, $data['user_id'], $data['attended']);

        return back()->with('success', $data['attended'] ? 'Asistencia registrada.' : 'Inasistencia registrada.');
    }

    public function copyWeek(Request $request)
    {
        $data = $request->validate(['week' => ['required', 'date']]);
        $n = $this->shifts->copyPreviousWeek($this->current->get(), CarbonImmutable::parse($data['week']), $request->user());

        return back()->with($n ? 'success' : 'error', $n
            ? "Se copiaron {$n} ".($n === 1 ? 'turno' : 'turnos').' de la semana anterior.'
            : 'No hay turnos de la semana anterior para copiar en días libres de esta semana.');
    }

    public function report(Request $request)
    {
        [$from, $to] = $this->range($request);

        return Inertia::render('admin/shifts/report', [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'rows' => $this->shifts->report($this->current->get(), $from, $to),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        [$from, $to] = $this->range($request);
        $shifts = $this->shifts->shifts($this->current->get(), $from, $to);

        return response()->streamDownload(function () use ($shifts) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Fecha', 'Día', 'Inicio', 'Término', 'Horas', 'Turno', 'Persona', 'Asistió'], ';');
            foreach ($shifts as $s) {
                foreach ($s->users as $u) {
                    fputcsv($out, [$s->date->format('d/m/Y'), ucfirst($s->date->translatedFormat('l')), $s->starts_at, $s->ends_at,
                        str_replace('.', ',', (string) round($s->minutes() / 60, 2)), $s->label, $u->name, $u->pivot->attended ? 'Sí' : 'No'], ';');
                }
            }
            fclose($out);
        }, 'turnos-'.$from->format('Ymd').'-'.$to->format('Ymd').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    protected function present(StaffShift $s): array
    {
        return [
            'id' => $s->id, 'date' => $s->date->toDateString(), 'starts_at' => $s->starts_at, 'ends_at' => $s->ends_at,
            'label' => $s->label, 'notes' => $s->notes, 'hours' => round($s->minutes() / 60, 1),
            'users' => $s->users->map(fn ($u) => ['id' => $u->id, 'name' => $u->name, 'attended' => (bool) $u->pivot->attended])->all(),
        ];
    }

    protected function validated(Request $request): array
    {
        return $request->validate([
            'date' => ['required', 'date'],
            'starts_at' => ['required', 'date_format:H:i'],
            'ends_at' => ['required', 'date_format:H:i'],
            'label' => ['nullable', 'string', 'max:40'],
            'notes' => ['nullable', 'string', 'max:255'],
            'user_ids' => ['array'],
            'user_ids.*' => ['integer'],
        ]);
    }

    protected function range(Request $request): array
    {
        $from = CarbonImmutable::parse($request->query('desde', today()->startOfMonth()->toDateString()));
        $to = CarbonImmutable::parse($request->query('hasta', today()->toDateString()));
        if ($from->gt($to)) {
            [$from, $to] = [$to, $from];
        }

        return [$from, $to->min($from->addDays(400))];
    }
}
