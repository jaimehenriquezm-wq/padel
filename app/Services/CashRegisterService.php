<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CashRegister;
use App\Models\Club;
use App\Models\Payment;
use App\Models\User;
use App\Support\BusinessDay;
use Illuminate\Support\Facades\DB;

/**
 * Apertura y cierre de caja.
 * Cobros sin caja abierta: al abrir la caja se le suman los cobros manuales de la misma jornada que quedaron sin caja
 * (así siempre aparecen en un cierre). La pantalla avisa al cobrar en efectivo cuando no hay caja abierta.
 */
class CashRegisterService
{
    public function open(Club $club, int $openingAmount, ?User $user = null): CashRegister
    {
        if (CashRegister::withoutGlobalScopes()->where('club_id', $club->id)->whereNull('closed_at')->exists()) {
            throw new BusinessRuleException('Ya hay una caja abierta. Ciérrala antes de abrir otra.');
        }

        return DB::transaction(function () use ($club, $openingAmount, $user) {
            $register = CashRegister::create([
                'club_id' => $club->id,
                'opened_by' => $user?->id,
                'opened_at' => now(),
                'opening_amount' => $openingAmount,
            ]);
            Payment::withoutGlobalScopes()->where('club_id', $club->id)->whereNull('cash_register_id')
                ->where('method', '!=', PaymentMethod::Flow->value)->where('status', PaymentStatus::Paid->value)
                ->whereBetween('paid_at', [BusinessDay::start($club, BusinessDay::today($club)), now()])
                ->update(['cash_register_id' => $register->id]);

            return $register;
        });
    }

    /** Cobros de hoy que quedaron sin caja (se sumarán a la próxima caja que se abra hoy). */
    public function orphanPayments(Club $club): array
    {
        $q = Payment::withoutGlobalScopes()->where('club_id', $club->id)->whereNull('cash_register_id')
            ->where('method', '!=', PaymentMethod::Flow->value)->where('status', PaymentStatus::Paid->value)
            ->whereBetween('paid_at', [BusinessDay::start($club, BusinessDay::today($club)), now()]);

        return ['count' => (clone $q)->count(), 'amount' => (int) $q->sum('amount')];
    }

    /**
     * Lo esperado por medio de pago: cobros de la caja menos reembolsos y gastos pagados desde ella (efectivo suma el monto inicial).
     * Un pago reembolsado sigue contando en la caja donde entró y se descuenta en la caja desde donde se devolvió.
     */
    public function expected(CashRegister $register): array
    {
        $byMethod = Payment::withoutGlobalScopes()->where('cash_register_id', $register->id)
            ->whereIn('status', [PaymentStatus::Paid->value, PaymentStatus::Refunded->value])
            ->selectRaw('method, SUM(amount) as total')->groupBy('method')->pluck('total', 'method')->map(fn ($v) => (int) $v)->all();
        $refunds = Payment::withoutGlobalScopes()->where('refund_register_id', $register->id)->where('status', PaymentStatus::Refunded->value)
            ->selectRaw('method, SUM(amount) as total')->groupBy('method')->pluck('total', 'method')->map(fn ($v) => (int) $v)->all();
        $expenses = $register->expenses()->selectRaw('method, SUM(amount) as total')->groupBy('method')->pluck('total', 'method')->map(fn ($v) => (int) $v)->all();

        $out = [];
        foreach (PaymentMethod::cases() as $m) {
            if ($m === PaymentMethod::Flow) {
                continue;
            }
            $out[$m->value] = ($byMethod[$m->value] ?? 0) - ($refunds[$m->value] ?? 0) - ($expenses[$m->value] ?? 0) + ($m === PaymentMethod::Cash ? (int) $register->opening_amount : 0);
        }

        return $out;
    }

    /** @param array<string,int> $counted monto contado por medio de pago */
    public function close(CashRegister $register, array $counted, ?User $user = null, ?string $notes = null): CashRegister
    {
        if (! $register->isOpen()) {
            throw new BusinessRuleException('Esta caja ya está cerrada.');
        }
        $expected = $this->expected($register);
        $counted = array_map('intval', $counted);
        $difference = array_sum($counted) - array_sum(array_intersect_key($expected, $counted));

        $register->update([
            'closed_at' => now(),
            'closed_by' => $user?->id,
            'expected' => $expected,
            'counted' => $counted,
            'difference' => $difference,
            'notes' => $notes,
        ]);
        if ($difference !== 0) {
            AuditLog::record('cash.difference', $register, 'Diferencia de caja: '.$difference);
        }

        return $register;
    }
}
