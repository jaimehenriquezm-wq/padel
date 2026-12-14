<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CashRegister;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\ReservationParticipant;
use App\Models\Sale;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/** Registra cobros manuales (y, en la fase 2, los de Flow) contra una reserva, inscripción o venta. */
class PaymentService
{
    public function register(Model $payable, int $amount, PaymentMethod|string $method, ?User $receiver = null, ?string $notes = null, bool $allowOverpay = false, ?ReservationParticipant $participant = null): Payment
    {
        $method = $method instanceof PaymentMethod ? $method : PaymentMethod::from($method);
        if ($amount <= 0) {
            throw new BusinessRuleException('El monto debe ser mayor a cero.');
        }
        /** @var Reservation|TournamentRegistration|Sale $payable */
        $balance = max(0, $payable->amountDue() - (int) $payable->paid);
        if (! $allowOverpay && $amount > $balance) {
            throw new BusinessRuleException('El monto supera el saldo pendiente ($'.number_format($balance, 0, ',', '.').').');
        }

        return DB::transaction(function () use ($payable, $amount, $method, $receiver, $notes, $participant) {
            $register = $this->openRegister($payable->club_id);
            $payment = Payment::create([
                'club_id' => $payable->club_id,
                'payable_type' => $payable->getMorphClass(),
                'payable_id' => $payable->getKey(),
                'reservation_participant_id' => $participant?->id,
                'user_id' => $participant ? $participant->user_id : $this->payerId($payable),
                'amount' => $amount,
                'method' => $method,
                'status' => PaymentStatus::Paid,
                'cash_register_id' => $register?->id,
                'received_by' => $receiver?->id ?? auth()->id(),
                'paid_at' => now(),
                'notes' => $notes,
            ]);
            $payable->recalculatePaid();

            return $payment;
        });
    }

    public function refund(Payment $payment, ?string $reason = null): Payment
    {
        $payment->update(['status' => PaymentStatus::Refunded, 'notes' => trim(($payment->notes ? $payment->notes.' · ' : '').'Reembolso: '.$reason)]);
        $payment->payable?->recalculatePaid();
        AuditLog::record('payment.refunded', $payment, 'Reembolso de $'.number_format($payment->amount, 0, ',', '.').($reason ? ": {$reason}" : ''));

        return $payment;
    }

    public function openRegister(int $clubId): ?CashRegister
    {
        return CashRegister::withoutGlobalScopes()->where('club_id', $clubId)->whereNull('closed_at')->latest('opened_at')->first();
    }

    protected function payerId(Model $payable): ?int
    {
        return match (true) {
            $payable instanceof Reservation => $payable->user_id,
            $payable instanceof TournamentRegistration => $payable->player1_id,
            $payable instanceof Sale => $payable->user_id,
            default => null,
        };
    }
}
