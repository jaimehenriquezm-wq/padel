<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CashRegister;
use App\Models\Club;
use App\Models\User;

class CashRegisterService
{
    public function open(Club $club, int $openingAmount, ?User $user = null): CashRegister
    {
        if (CashRegister::withoutGlobalScopes()->where('club_id', $club->id)->whereNull('closed_at')->exists()) {
            throw new BusinessRuleException('Ya hay una caja abierta. Ciérrala antes de abrir otra.');
        }

        return CashRegister::create([
            'club_id' => $club->id,
            'opened_by' => $user?->id,
            'opened_at' => now(),
            'opening_amount' => $openingAmount,
        ]);
    }

    /** Lo esperado por medio de pago: cobros de la caja menos gastos pagados desde ella (efectivo suma el monto inicial). */
    public function expected(CashRegister $register): array
    {
        $byMethod = $register->payments()->where('status', PaymentStatus::Paid->value)
            ->selectRaw('method, SUM(amount) as total')->groupBy('method')->pluck('total', 'method')->map(fn ($v) => (int) $v)->all();
        $expenses = $register->expenses()->selectRaw('method, SUM(amount) as total')->groupBy('method')->pluck('total', 'method')->map(fn ($v) => (int) $v)->all();

        $out = [];
        foreach (PaymentMethod::cases() as $m) {
            if ($m === PaymentMethod::Flow) {
                continue;
            }
            $out[$m->value] = ($byMethod[$m->value] ?? 0) - ($expenses[$m->value] ?? 0) + ($m === PaymentMethod::Cash ? (int) $register->opening_amount : 0);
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
