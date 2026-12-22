<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Club;
use App\Models\CourtBlock;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\User;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/** Indicadores del club: lo que el dueño mira para saber cómo opera. */
class ReportService
{
    public function __construct(protected ClubSchedule $schedule, protected HandoverService $handovers) {}

    /** Resumen del día para el panel de inicio y el dueño. */
    public function today(Club $club): array
    {
        $from = CarbonImmutable::today();
        $to = $from->endOfDay();

        $payments = $this->payments($club, BusinessDay::today($club), BusinessDay::today($club));
        $reservations = $this->reservations($club, $from, $to)->filter(fn ($r) => ! $r->isCancelled());
        $courts = $club->courts()->active()->count();
        $hours = $this->schedule->hoursFor($club, $from);
        $openMinutes = $hours ? (int) $hours[0]->diffInMinutes($hours[1]) * max(1, $courts) : 0;
        $occupied = $reservations->sum(fn ($r) => $r->minutes())
            + $this->blocks($club, $from, $to)->where('reason', 'tournament')->sum(fn ($b) => $b->starts_at->diffInMinutes($b->ends_at));

        $register = app(PaymentService::class)->openRegister($club->id);

        return [
            'income' => (int) $payments->sum('amount'),
            'income_by_method' => $this->byMethod($payments),
            'reservations' => $reservations->count(),
            'billed' => (int) $reservations->sum(fn ($r) => $r->amountDue()),
            'pending' => (int) $reservations->sum(fn ($r) => $r->balance()),
            'occupancy' => $openMinutes ? round($occupied / $openMinutes * 100, 1) : 0,
            'expenses' => (int) Expense::withoutGlobalScopes()->where('club_id', $club->id)->whereDate('spent_on', $from)->sum('amount'),
            'register' => $register ? [
                'id' => $register->id,
                'opened_at' => $register->opened_at->format('H:i'),
                'opened_by' => $register->opener?->name,
                'expected' => app(CashRegisterService::class)->expected($register),
            ] : null,
            'handovers' => $this->handovers->summary($club),
        ];
    }

    /** Rendimiento por cancha en un período. */
    public function courtPerformance(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $courts = $club->courts()->withTrashed()->ordered()->get();
        $reservations = $this->reservations($club, $from, $to)->filter(fn ($r) => ! $r->isCancelled())->groupBy('court_id');
        $cancelled = $this->reservations($club, $from, $to)->filter(fn ($r) => $r->isCancelled())->groupBy('court_id');
        $blocks = $this->blocks($club, $from, $to)->groupBy('court_id');
        $days = max(1, (int) $from->diffInDays($to) + 1);
        $openMinutes = $this->schedule->openMinutes($club, $from, $to);

        $rows = $courts->map(function ($court) use ($reservations, $cancelled, $blocks, $days, $openMinutes) {
            $list = $reservations[$court->id] ?? collect();
            $minutes = $list->sum(fn ($r) => $r->minutes());
            $blocked = ($blocks[$court->id] ?? collect())->sum(fn ($b) => $b->starts_at->diffInMinutes($b->ends_at));
            $revenue = (int) $list->sum(fn ($r) => $r->amountDue()) + (int) ($cancelled[$court->id] ?? collect())->sum(fn ($r) => $r->amountDue());

            return [
                'court_id' => $court->id,
                'name' => $court->name,
                'description' => $court->description(),
                'reservations' => $list->count(),
                'per_day' => round($list->count() / $days, 1),
                'hours' => round($minutes / 60, 1),
                'blocked_hours' => round($blocked / 60, 1),
                'occupancy' => $openMinutes ? round(($minutes + $blocked) / $openMinutes * 100, 1) : 0,
                'revenue' => $revenue,
                'revenue_per_open_hour' => $openMinutes ? (int) round($revenue / ($openMinutes / 60)) : 0,
                'classes' => $list->whereNotNull('coach_id')->count(),
                'cancelled' => ($cancelled[$court->id] ?? collect())->count(),
            ];
        })->sortByDesc('revenue')->values();

        return $rows->map(fn ($r, $i) => $r + ['rank' => $i + 1])->all();
    }

    /** Reservas por día y cancha (serie para el gráfico). */
    public function dailyByCourt(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $courts = $club->courts()->ordered()->get(['id', 'name']);
        $res = $this->reservations($club, $from, $to)->filter(fn ($r) => ! $r->isCancelled());
        $out = [];
        for ($d = $from; $d->lte($to); $d = $d->addDay()) {
            $row = ['date' => $d->format('Y-m-d'), 'label' => $d->translatedFormat('D j')];
            foreach ($courts as $c) {
                $row[$c->name] = $res->filter(fn ($r) => $r->court_id === $c->id && $r->starts_at->isSameDay($d))->count();
            }
            $out[] = $row;
        }

        return ['courts' => $courts->pluck('name')->all(), 'days' => $out];
    }

    /** Ocupación por día de la semana y hora (%). */
    public function heatmap(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $courts = max(1, $club->courts()->active()->count());
        $res = $this->reservations($club, $from, $to)->filter(fn ($r) => ! $r->isCancelled());
        $minutes = [];
        foreach ($res as $r) {
            for ($t = CarbonImmutable::parse($r->starts_at); $t->lt($r->ends_at); $t = $t->addMinutes(30)) {
                $minutes[$t->isoWeekday()][(int) $t->format('G')] = ($minutes[$t->isoWeekday()][(int) $t->format('G')] ?? 0) + 30;
            }
        }
        // cuántas veces aparece cada día de la semana en el período
        $weekdayCount = array_fill(1, 7, 0);
        for ($d = $from; $d->lte($to); $d = $d->addDay()) {
            $weekdayCount[$d->isoWeekday()]++;
        }
        $grid = [];
        foreach (range(1, 7) as $wd) {
            foreach (range(7, 23) as $h) {
                $capacity = 60 * $courts * max(1, $weekdayCount[$wd]);
                $grid[] = ['weekday' => $wd, 'hour' => $h, 'occupancy' => round(($minutes[$wd][$h] ?? 0) / $capacity * 100)];
            }
        }

        return $grid;
    }

    /** Ingresos cobrados por concepto, medio de pago y día; descuentos y cortesías. */
    public function income(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $payments = $this->payments($club, $from, $to);
        $byConcept = $payments->groupBy(fn (Payment $p) => $p->conceptGroup())->map(fn ($g) => (int) $g->sum('amount'))->all();
        $daily = [];
        for ($d = $from; $d->lte($to); $d = $d->addDay()) {
            $daily[] = ['date' => $d->format('Y-m-d'), 'label' => $d->translatedFormat('j M'),
                'amount' => (int) $payments->filter(fn ($p) => BusinessDay::of($club, $p->paid_at) === $d->toDateString())->sum('amount')];
        }
        $res = $this->reservations($club, $from, $to);
        $discounts = $res->where('discount', '>', 0);

        $expenses = Expense::withoutGlobalScopes()->where('club_id', $club->id)
            ->whereBetween('spent_on', [$from->startOfDay(), $to->endOfDay()])->get();

        $total = (int) $payments->sum('amount');
        $expenseTotal = (int) $expenses->sum('amount');

        return [
            'total' => $total,
            'by_concept' => $byConcept,
            'by_method' => $this->byMethod($payments),
            'daily' => $daily,
            'discounts' => [
                'count' => $discounts->count(),
                'amount' => (int) $discounts->sum('discount'),
                'courtesies' => $res->where('total', 0)->where('list_price', '>', 0)->count(),
                'by_user' => $discounts->groupBy(fn ($r) => $r->creator?->name ?? 'Sin registro')->map(fn ($g) => (int) $g->sum('discount'))->all(),
            ],
            'expenses' => [
                'total' => $expenseTotal,
                'by_category' => $expenses->groupBy(fn ($e) => $e->category->getLabel())->map(fn ($g) => (int) $g->sum('amount'))->all(),
            ],
            'result' => $total - $expenseTotal,
            // Mismo criterio que Finanzas, pero solo lo originado en el período.
            'pending_balance' => app(BalanceService::class)->pendingTotal($club, $from, $to),
        ];
    }

    /** Profesores: horas, clases, alumnos, ingreso generado y lo que se les debe. */
    public function coaches(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $classes = $this->reservations($club, $from, $to)->whereNotNull('coach_id')->filter(fn ($r) => ! $r->isCancelled());
        $settlements = app(CoachSettlementService::class);

        return $classes->groupBy('coach_id')->map(function (Collection $list, $coachId) use ($club, $from, $to, $settlements) {
            $coach = User::find($coachId);
            $preview = $settlements->preview($club, (int) $coachId, $from, $to);

            return [
                'coach_id' => (int) $coachId,
                'name' => $coach?->name,
                'classes' => $list->count(),
                'hours' => round($list->sum(fn ($r) => $r->minutes()) / 60, 1),
                'students' => $list->pluck('user_id')->merge($list->flatMap(fn ($r) => $r->participants->pluck('user_id')))->filter()->unique()->count(),
                'revenue' => (int) $list->sum('total'),
                'owed' => $preview['amount'],
            ];
        })->sortByDesc('hours')->values()->all();
    }

    /** Jugadores: frecuentes, inactivos, nuevos, cancelaciones e inasistencias. */
    public function players(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $res = $this->reservations($club, $from, $to)->whereNotNull('user_id');
        $frequent = $res->filter(fn ($r) => ! $r->isCancelled())->groupBy('user_id')
            ->map(fn ($g) => ['name' => $g->first()->user?->name, 'reservations' => $g->count(), 'spent' => (int) $g->sum(fn ($r) => $r->amountDue())])
            ->sortByDesc('reservations')->take(10)->values()->all();

        $lastByUser = Reservation::withoutGlobalScopes()->where('club_id', $club->id)->whereNotNull('user_id')
            ->selectRaw('user_id, MAX(starts_at) as last_at, COUNT(*) as total')->groupBy('user_id')->get();
        $inactive = $lastByUser->filter(fn ($r) => CarbonImmutable::parse($r->last_at)->lt(now()->subDays(30)) && $r->total >= 3)
            ->sortByDesc('total')->take(10)
            ->map(fn ($r) => ['name' => User::find($r->user_id)?->name, 'last_at' => CarbonImmutable::parse($r->last_at)->format('d/m/Y'), 'reservations' => (int) $r->total])
            ->values()->all();

        $total = $res->count() ?: 1;

        return [
            'frequent' => $frequent,
            'inactive' => $inactive,
            'new_players' => $club->memberships()->whereBetween('created_at', [$from, $to->endOfDay()])->count(),
            'cancellation_rate' => round($res->filter(fn ($r) => $r->isCancelled())->count() / $total * 100, 1),
            'no_show_rate' => round($res->where('status.value', 'no_show')->count() / $total * 100, 1),
        ];
    }

    protected function payments(Club $club, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return Payment::withoutGlobalScopes()->with('payable')
            ->where('club_id', $club->id)->where('status', PaymentStatus::Paid->value)
            ->whereBetween('paid_at', BusinessDay::range($club, $from, $to))->get();
    }

    protected function reservations(Club $club, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return Reservation::withoutGlobalScopes()->with(['user', 'creator', 'participants'])
            ->where('club_id', $club->id)
            ->whereBetween('starts_at', [$from->startOfDay(), $to->endOfDay()])->get();
    }

    protected function blocks(Club $club, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return CourtBlock::withoutGlobalScopes()->where('club_id', $club->id)
            ->where('starts_at', '<', $to->endOfDay())->where('ends_at', '>', $from->startOfDay())->get();
    }

    protected function byMethod(Collection $payments): array
    {
        $out = [];
        foreach (PaymentMethod::cases() as $m) {
            $out[$m->value] = ['label' => $m->getLabel(), 'amount' => (int) $payments->where('method', $m)->sum('amount')];
        }

        return $out;
    }
}
