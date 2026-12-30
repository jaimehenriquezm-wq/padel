<?php

namespace App\Services;

use App\Enums\ExpenseKind;
use App\Enums\PaymentStatus;
use App\Models\Club;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Sale;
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
