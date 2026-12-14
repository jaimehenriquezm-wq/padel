<?php

namespace App\Services;

use App\Enums\ExpenseCategory;
use App\Enums\ExpenseKind;
use App\Enums\PaymentMethod;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Expense;
use App\Models\User;
use Carbon\CarbonImmutable;

/** Gastos del club: fijos (internet, arriendo, sueldos…) y variables (luz, agua, insumos…). */
class ExpenseService
{
    public function __construct(protected PaymentService $payments) {}

    /** @param array{category:string, kind?:?string, description:string, amount:int, method:string, spent_on?:?string} $data */
    public function create(Club $club, array $data, User $by): Expense
    {
        $category = ExpenseCategory::from($data['category']);

        return Expense::create([
            'club_id' => $club->id,
            'category' => $category,
            'kind' => $data['kind'] ?? $category->kind()->value,
            'description' => $data['description'],
            'amount' => $data['amount'],
            'method' => $data['method'],
            'spent_on' => $data['spent_on'] ?? today()->toDateString(),
            // Pagado con efectivo de la caja abierta: se descuenta de lo que hay que rendir.
            'cash_register_id' => $data['method'] === 'cash' ? $this->payments->openRegister($club->id)?->id : null,
            'created_by' => $by->id,
        ]);
    }

    public function update(Expense $expense, array $data): Expense
    {
        $before = $expense->only(['category', 'kind', 'description', 'amount', 'spent_on']);
        $expense->update($data);
        if ((int) $before['amount'] !== (int) $expense->amount) {
            AuditLog::record('expense.updated', $expense, "Gasto «{$expense->description}» cambió de $".number_format($before['amount'], 0, ',', '.').' a $'.number_format($expense->amount, 0, ',', '.'));
        }

        return $expense;
    }

    public function delete(Expense $expense): void
    {
        AuditLog::record('expense.deleted', $expense, "Gasto eliminado: {$expense->description} ($".number_format($expense->amount, 0, ',', '.').')');
        $expense->delete();
    }

    /**
     * Copia los gastos fijos del mes anterior al mes indicado (misma fecha del mes, mismo monto),
     * omitiendo los que ya están cargados con la misma categoría y descripción.
     */
    public function copyFixedFromPreviousMonth(Club $club, CarbonImmutable $month, User $by): int
    {
        $month = $month->startOfMonth();
        $previous = Expense::withoutGlobalScopes()->where('club_id', $club->id)->where('kind', ExpenseKind::Fixed->value)
            ->whereBetween('spent_on', [$month->subMonth(), $month->subDay()->endOfDay()])->get();
        $existing = Expense::withoutGlobalScopes()->where('club_id', $club->id)->where('kind', ExpenseKind::Fixed->value)
            ->whereBetween('spent_on', [$month, $month->endOfMonth()])->get()
            ->map(fn (Expense $e) => $e->category->value.'|'.mb_strtolower($e->description))->all();

        $copied = 0;
        foreach ($previous as $e) {
            $key = $e->category->value.'|'.mb_strtolower($e->description);
            if (in_array($key, $existing, true)) {
                continue;
            }
            $day = min($e->spent_on->day, $month->daysInMonth);
            Expense::create([
                'club_id' => $club->id, 'category' => $e->category, 'kind' => ExpenseKind::Fixed, 'description' => $e->description,
                'amount' => $e->amount, 'method' => $e->method === PaymentMethod::Cash ? PaymentMethod::Transfer : $e->method,
                'spent_on' => $month->setDay($day)->toDateString(), 'created_by' => $by->id,
            ]);
            $existing[] = $key;
            $copied++;
        }

        return $copied;
    }
}
