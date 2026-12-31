<?php

namespace App\Services;

use App\Enums\ExpenseCategory;
use App\Enums\ExpenseKind;
use App\Enums\PaymentStatus;
use App\Models\Club;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\Sale;
use App\Models\TournamentRegistration;
use App\Support\BusinessDay;
use App\Support\Present;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Resumen financiero de un período: lo cobrado (ingresos), lo gastado (fijo y variable) y la ganancia.
 * Los ingresos son lo efectivamente cobrado en el período (criterio de caja, por jornada: ver BusinessDay); lo anotado a la cuenta
 * aparece como «por cobrar» hasta que se paga.
 */
class FinanceService
{
    public function __construct(protected BalanceService $balances) {}

    public function summary(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $payments = $this->payments($club, $from, $to);
        $expenses = $this->expenses($club, $from, $to);
        $sales = Sale::withoutGlobalScopes()->with('user')->where('club_id', $club->id)->whereNull('voided_at')
            ->whereBetween('sold_at', BusinessDay::range($club, $from, $to))->get();

        $income = (int) $payments->sum('amount');
        $spent = (int) $expenses->sum('amount');
        $fixed = (int) $expenses->where('kind', ExpenseKind::Fixed)->sum('amount');

        // Período anterior de igual largo, para comparar.
        $days = $from->diffInDays($to) + 1;
        $prevFrom = $from->subDays($days);
        $prevTo = $from->subDay();
        $prevIncome = (int) $this->payments($club, $prevFrom, $prevTo)->sum('amount');
        $prevSpent = (int) $this->expenses($club, $prevFrom, $prevTo)->sum('amount');

        $daily = [];
        for ($d = $from; $d->lte($to); $d = $d->addDay()) {
            $key = $d->toDateString();
            $daily[] = [
                'date' => $key,
                'income' => (int) $payments->filter(fn ($p) => BusinessDay::of($club, $p->paid_at) === $key)->sum('amount'),
                'expenses' => (int) $expenses->filter(fn ($e) => $e->spent_on->toDateString() === $key)->sum('amount'),
            ];
        }

        $withPlayer = $sales->whereNotNull('user_id');
        $debtors = collect($this->balances->debtors($club));

        return [
            'income' => [
                'total' => $income,
                'by_concept' => $payments->groupBy(fn (Payment $p) => $p->conceptGroup())->map(fn ($g) => (int) $g->sum('amount'))->sortDesc()->all(),
                'previous' => $prevIncome,
            ],
            'expenses' => [
                'total' => $spent,
                'fixed' => $fixed,
                'variable' => $spent - $fixed,
                'count' => $expenses->count(),
                'previous' => $prevSpent,
                'by_category' => $expenses->groupBy(fn (Expense $e) => $e->category->value)->map(fn (Collection $g) => [
                    'value' => $g->first()->category->value,
                    'category' => $g->first()->category->getLabel(),
                    'kind' => $g->first()->kind->value,
                    'amount' => (int) $g->sum('amount'),
                    'count' => $g->count(),
                ])->sortByDesc('amount')->values()->all(),
            ],
            'profit' => [
                'amount' => $income - $spent,
                'margin' => $income > 0 ? round(($income - $spent) / $income * 100, 1) : null,
                'previous' => $prevIncome - $prevSpent,
            ],
            'sales' => [
                'count' => $sales->count(),
                'units' => (int) $sales->sum('quantity'),
                'total' => (int) $sales->sum('total'),
                'collected' => (int) $sales->sum('paid'),
                'on_account' => (int) $sales->sum(fn (Sale $s) => $s->balance()),
                'with_player_rate' => $sales->count() ? round($withPlayer->count() / $sales->count() * 100, 1) : null,
                'top_products' => $sales->groupBy(fn (Sale $s) => mb_strtolower(trim($s->concept)))->map(fn (Collection $g) => [
                    'concept' => $g->first()->concept, 'units' => (int) $g->sum('quantity'), 'total' => (int) $g->sum('total'),
                ])->sortByDesc('total')->take(8)->values()->all(),
                'top_customers' => $withPlayer->groupBy('user_id')->map(fn (Collection $g) => [
                    'user' => Present::userBrief($g->first()->user),
                    'purchases' => $g->count(),
                    'total' => (int) $g->sum('total'),
                    'pending' => (int) $g->sum(fn (Sale $s) => $s->balance()),
                ])->sortByDesc('total')->take(10)->values()->all(),
            ],
            'daily' => $daily,
            'debtors' => $debtors->take(10)->map(fn ($r) => [
                'user' => Present::userBrief($r['user']), 'balance' => $r['balance'], 'oldest' => $r['oldest']?->format('d/m/Y'), 'items' => $r['items'],
            ])->all(),
            // Por cobrar a la fecha (todo lo pendiente, no solo del período), con el mismo criterio que Reportes.
            'pending_total' => $this->balances->pendingTotal($club),
        ];
    }

    /**
     * Resumen financiero de un período: cada entrada y salida de dinero, lo que queda y la rentabilidad
     * (lo que queda sobre lo que entró). Mismo criterio que `summary()`: lo cobrado y lo gastado en esas jornadas.
     * En períodos de más de 62 días la evolución se agrupa por mes.
     */
    public function statement(Club $club, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $payments = $this->payments($club, $from, $to)->loadMissing(['user', 'participant.user', 'receiver']);
        $payments->loadMorph('payable', [
            Reservation::class => ['court', 'user'],
            Sale::class => ['user'],
            TournamentRegistration::class => ['category.tournament', 'player1', 'player2'],
        ]);
        $expenses = $this->expenses($club, $from, $to)->loadMissing('creator');

        $movements = $payments->map(fn (Payment $p) => [
            'id' => "p{$p->id}", 'type' => 'in', 'date' => BusinessDay::of($club, $p->paid_at), 'time' => $p->paid_at->format('H:i'),
            'sort' => $p->paid_at->timestamp, 'group' => $p->conceptGroup(), 'detail' => $p->concept(), 'person' => $p->payerName(),
            'by' => $p->receiver?->name, 'method' => $p->method->getLabel(), 'amount' => (int) $p->amount,
        ])->toBase()->concat($expenses->map(fn (Expense $e) => [
            'id' => "g{$e->id}", 'type' => 'out', 'date' => $e->spent_on->toDateString(), 'time' => null,
            'sort' => PHP_INT_MAX, 'group' => $e->category->getLabel(), 'detail' => $e->description, 'person' => null,
            'by' => $e->creator?->name, 'method' => $e->method->getLabel(), 'amount' => (int) $e->amount,
        ])->toBase())->sortBy([['date', 'asc'], ['sort', 'asc'], ['id', 'asc']])->values();

        $sum = fn (Collection $rows, string $type) => (int) $rows->where('type', $type)->sum('amount');
        $in = $sum($movements, 'in');
        $out = $sum($movements, 'out');
        $byMonth = $from->diffInDays($to) > 62;

        $balance = 0;
        $evolution = $movements->groupBy(fn (array $m) => $byMonth ? substr($m['date'], 0, 7) : $m['date'])
            ->map(function (Collection $g, string $key) use ($sum, &$balance) {
                $in = $sum($g, 'in');
                $out = $sum($g, 'out');
                $balance += $in - $out;

                return ['key' => $key, 'in' => $in, 'out' => $out, 'net' => $in - $out, 'balance' => $balance];
            })->values()->all();
        $groups = fn (string $type) => $movements->where('type', $type)->groupBy('group')
            ->map(fn (Collection $g, string $name) => ['name' => $name, 'amount' => (int) $g->sum('amount'), 'count' => $g->count()])
            ->sortByDesc('amount')->values()->all();

        return [
            'in' => $in,
            'out' => $out,
            'net' => $in - $out,
            'margin' => $in > 0 ? round(($in - $out) / $in * 100, 1) : null,
            'in_groups' => $groups('in'),
            'out_groups' => $groups('out'),
            'methods' => $movements->groupBy('method')->map(fn (Collection $g, string $name) => [
                'name' => $name, 'in' => $sum($g, 'in'), 'out' => $sum($g, 'out'), 'net' => $sum($g, 'in') - $sum($g, 'out'),
            ])->sortByDesc('in')->values()->all(),
            'evolution' => $evolution,
            'by_month' => $byMonth,
            // Gastos habituales de un club sin nada registrado en el período: la rentabilidad puede verse más alta que la real.
            'missing_expenses' => collect([ExpenseCategory::Rent, ExpenseCategory::Salaries, ExpenseCategory::Electricity, ExpenseCategory::Water, ExpenseCategory::Internet])
                ->reject(fn (ExpenseCategory $c) => $expenses->contains('category', $c))->map(fn (ExpenseCategory $c) => $c === ExpenseCategory::Salaries ? 'Pago al personal (sueldos)' : $c->getLabel())->values()->all(),
            // Originado en el período y todavía sin pagar: no está en lo que entró.
            'pending' => $this->balances->pendingTotal($club, $from, $to),
            'movements' => $movements->map(fn (array $m) => collect($m)->except('sort')->all())->all(),
        ];
    }

    /**
     * Gastos por categoría, mes a mes. Muestra los últimos meses hasta el actual; si el período elegido
     * queda fuera de esa ventana, termina en el mes de `$to`.
     */
    public function expensesByMonth(Club $club, CarbonImmutable $to, int $months = 6): array
    {
        $last = BusinessDay::today($club)->startOfMonth();
        $target = $to->startOfMonth();
        if ($target->gt($last) || $target->lt($last->subMonths($months - 1))) {
            $last = $target;
        }
        $first = $last->subMonths($months - 1);
        $expenses = $this->expenses($club, $first, $last->endOfMonth());
        $keys = collect(range(0, $months - 1))->map(fn (int $i) => $first->addMonths($i)->format('Y-m'));
        $perMonth = fn (Collection $g) => $keys->map(fn (string $k) => (int) $g->filter(fn (Expense $e) => $e->spent_on->format('Y-m') === $k)->sum('amount'))->all();

        return [
            'months' => $keys->all(),
            'rows' => $expenses->groupBy(fn (Expense $e) => $e->category->value)->map(fn (Collection $g) => [
                'value' => $g->first()->category->value,
                'category' => $g->first()->category->getLabel(),
                'amounts' => $perMonth($g),
                'total' => (int) $g->sum('amount'),
            ])->sortByDesc('total')->values()->all(),
            'totals' => $perMonth($expenses),
            'total' => (int) $expenses->sum('amount'),
        ];
    }

    protected function payments(Club $club, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return Payment::withoutGlobalScopes()->with('payable')
            ->where('club_id', $club->id)->where('status', PaymentStatus::Paid->value)
            ->whereBetween('paid_at', BusinessDay::range($club, $from, $to))->get();
    }

    protected function expenses(Club $club, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return Expense::withoutGlobalScopes()->where('club_id', $club->id)
            ->whereBetween('spent_on', [$from->startOfDay(), $to->endOfDay()])->get();
    }
}
