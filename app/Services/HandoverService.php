<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CashHandover;
use App\Models\Club;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\User;

/**
 * Rendiciones de los encargados al dueño.
 * Por rendir = efectivo que cobró el encargado − gastos en efectivo que pagó − lo que ya entregó.
 * (Transferencias, débito y crédito llegan directo a la cuenta del club: no se rinden en mano.)
 */
class HandoverService
{
    public function pendingFor(Club $club, int $userId): array
    {
        $collected = (int) Payment::withoutGlobalScopes()->where('club_id', $club->id)
            ->where('received_by', $userId)->where('method', PaymentMethod::Cash->value)
            ->where('status', PaymentStatus::Paid->value)->sum('amount');
        $spent = (int) Expense::withoutGlobalScopes()->where('club_id', $club->id)
            ->where('created_by', $userId)->where('method', PaymentMethod::Cash->value)->sum('amount');
        $handed = (int) CashHandover::withoutGlobalScopes()->where('club_id', $club->id)
            ->where('from_user_id', $userId)->sum('amount');
        $unconfirmed = (int) CashHandover::withoutGlobalScopes()->where('club_id', $club->id)
            ->where('from_user_id', $userId)->whereNull('confirmed_at')->sum('amount');

        return [
            'collected_cash' => $collected,
            'cash_expenses' => $spent,
            'handed' => $handed,
            'unconfirmed' => $unconfirmed,
            'pending' => $collected - $spent - $handed,
        ];
    }

    /** Resumen por encargado: quién tiene cuánto por rendir. */
    public function summary(Club $club): array
    {
        $userIds = Payment::withoutGlobalScopes()->where('club_id', $club->id)->where('method', PaymentMethod::Cash->value)
            ->whereNotNull('received_by')->distinct()->pluck('received_by');

        return User::whereIn('id', $userIds)->orderBy('name')->get()
            ->map(fn (User $u) => ['user' => ['id' => $u->id, 'name' => $u->name]] + $this->pendingFor($club, $u->id))
            ->values()->all();
    }

    public function handover(Club $club, User $from, int $amount, PaymentMethod|string $method = PaymentMethod::Cash, ?User $to = null, ?string $notes = null): CashHandover
    {
        if ($amount <= 0) {
            throw new BusinessRuleException('El monto a rendir debe ser mayor a cero.');
        }
        $method = $method instanceof PaymentMethod ? $method : PaymentMethod::from($method);
        $h = CashHandover::create([
            'club_id' => $club->id,
            'cash_register_id' => app(PaymentService::class)->openRegister($club->id)?->id,
            'from_user_id' => $from->id,
            'to_user_id' => $to?->id,
            'amount' => $amount,
            'method' => $method,
            'handed_at' => now(),
            'notes' => $notes,
        ]);
        AuditLog::record('cash.handover', $h, $from->name.' rinde $'.number_format($amount, 0, ',', '.'));

        return $h;
    }

    public function confirm(CashHandover $handover, User $owner): CashHandover
    {
        $handover->update(['confirmed_at' => now(), 'confirmed_by' => $owner->id, 'to_user_id' => $handover->to_user_id ?? $owner->id]);
        AuditLog::record('cash.handover_confirmed', $handover, $owner->name.' confirma recepción');

        return $handover;
    }
}
