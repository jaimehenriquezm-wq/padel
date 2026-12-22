<?php

namespace App\Services;

use App\Enums\ExpenseCategory;
use App\Enums\ExpenseKind;
use App\Enums\PaymentMethod;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Expense;
use App\Models\User;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;

/** Gastos del club: fijos (internet, arriendo, sueldos…) y variables (luz, agua, insumos…). */
class ExpenseService
{
    public function __construct(protected PaymentService $payments) {}

    /**
     * @param  array{category:string, kind?:?string, description:string, amount:int, method:string, spent_on?:?string}  $data
     * @param  bool  $fromCash  true cuando se registra desde la Caja: solo entonces un gasto en efectivo de hoy sale de la caja abierta.
     */
    public function create(Club $club, array $data, User $by, bool $fromCash = false): Expense
    {
        $category = ExpenseCategory::from($data['category']);
        // Sin fecha, el gasto es de la jornada en curso (a la 1:00 aún cuenta para el día anterior).
        $today = BusinessDay::today($club);
        $spentOn = CarbonImmutable::parse($data['spent_on'] ?? $today->toDateString());
        $linkRegister = $fromCash && $data['method'] === PaymentMethod::Cash->value && ($spentOn->isSameDay($today) || $spentOn->isToday());

        return Expense::create([
            'club_id' => $club->id,
            'category' => $category,
            'kind' => $data['kind'] ?? $category->kind()->value,
            'description' => $data['description'],
            'amount' => $data['amount'],
            'method' => $data['method'],
            'spent_on' => $spentOn->toDateString(),
            // Pagado hoy con efectivo de la caja abierta: se descuenta de su esperado al cerrar.
            'cash_register_id' => $linkRegister ? $this->payments->openRegister($club->id)?->id : null,
            'created_by' => $by->id,
        ]);
    }

    public function update(Expense $expense, array $data): Expense
    {
        $before = $expense->only(['category', 'kind', 'description', 'amount', 'spent_on']);
        $expense->fill($data);
        // Si deja de ser en efectivo o cambia de día, ya no sale de la caja donde se anotó.
        if ($expense->cash_register_id && ($expense->method !== PaymentMethod::Cash || ! $expense->spent_on->isSameDay($before['spent_on']))) {
            $expense->cash_register_id = null;
        }
        $expense->save();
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
