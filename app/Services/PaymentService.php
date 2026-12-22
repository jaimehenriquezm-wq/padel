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
    public function register(Model $payable, int $amount, PaymentMethod|string $method, ?User $receiver = null, ?string $notes = null, bool $allowOverpay = false, ?ReservationParticipant $participant = null, ?int $payerId = null): Payment
    {
        $method = $method instanceof PaymentMethod ? $method : PaymentMethod::from($method);
        if ($amount <= 0) {
            throw new BusinessRuleException('El monto debe ser mayor a cero.');
        }

        return DB::transaction(function () use ($payable, $amount, $method, $receiver, $notes, $participant, $allowOverpay, $payerId) {
            // Relee el cobrable bloqueado: dos cobros simultáneos no pueden pasarse del saldo.
            /** @var Reservation|TournamentRegistration|Sale $locked */
            $locked = $payable->newQueryWithoutScopes()->lockForUpdate()->findOrFail($payable->getKey());
            $balance = max(0, $locked->amountDue() - (int) $locked->paid);
            if (! $allowOverpay && $amount > $balance) {
                throw new BusinessRuleException('El monto supera el saldo pendiente ($'.number_format($balance, 0, ',', '.').').');
            }

            $register = $this->openRegister($locked->club_id);
            $payment = Payment::create([
                'club_id' => $locked->club_id,
                'payable_type' => $locked->getMorphClass(),
                'payable_id' => $locked->getKey(),
                'reservation_participant_id' => $participant?->id,
                'user_id' => $participant ? $participant->user_id : ($payerId ?? $this->payerId($locked)),
                'amount' => $amount,
                'method' => $method,
                'status' => PaymentStatus::Paid,
                'cash_register_id' => $register?->id,
                'received_by' => $receiver?->id ?? auth()->id(),
                'paid_at' => now(),
                'notes' => $notes,
            ]);
            $locked->recalculatePaid();
            $payable->setRawAttributes($locked->getAttributes(), true);

            return $payment;
        });
    }

    /**
     * Cobro de una inscripción por persona: a uno de los jugadores ($payerId) o, sin $payerId y con pareja completa,
     * repartido en dos pagos (uno a nombre de cada jugador), para saber cuánto pagó cada uno.
     *
     * @return list<Payment>
     */
    public function registerForRegistration(TournamentRegistration $registration, int $amount, PaymentMethod|string $method, ?User $receiver = null, ?int $payerId = null): array
    {
        $players = array_values(array_filter([$registration->player1_id, $registration->player2_id]));
        if ($payerId !== null && ! in_array($payerId, $players, true)) {
            throw new BusinessRuleException('Quien paga debe ser uno de los jugadores de la pareja.');
        }
        if ($payerId === null && count($players) === 2 && $amount >= 2) {
            return DB::transaction(fn () => [
                $this->register($registration, (int) ceil($amount / 2), $method, $receiver, payerId: $players[0]),
                $this->register($registration, intdiv($amount, 2), $method, $receiver, payerId: $players[1]),
            ]);
        }

        return [$this->register($registration, $amount, $method, $receiver, payerId: $payerId)];
    }

    /**
     * Reembolsa un pago manual. Si es en efectivo, el dinero sale de la caja abierta (se descuenta de su esperado).
     * Si con el reembolso una venta de mesón queda sin pagos, la venta se anula y devuelve su stock.
     */
    public function refund(Payment $payment, ?string $reason = null, ?User $by = null, bool $voidSale = true): Payment
    {
        return DB::transaction(function () use ($payment, $reason, $by, $voidSale) {
            $locked = Payment::withoutGlobalScopes()->lockForUpdate()->findOrFail($payment->id);
            if ($locked->status !== PaymentStatus::Paid) {
                throw new BusinessRuleException('Solo se pueden reembolsar pagos vigentes; este pago está '.mb_strtolower($locked->status->getLabel()).'.');
            }
            if ($locked->method === PaymentMethod::Flow) {
                throw new BusinessRuleException('Los pagos en línea se reembolsan desde Flow, no desde la caja.');
            }

            $open = $this->openRegister($locked->club_id);
            $refundRegister = $locked->method === PaymentMethod::Cash
                ? $open?->id
                // Transferencias y tarjetas no salen del cajón: solo dejan de contar si su caja sigue abierta.
                : ($locked->cash_register_id && $locked->cash_register_id === $open?->id ? $open->id : null);

            $locked->update([
                'status' => PaymentStatus::Refunded,
                'refunded_at' => now(),
                'refunded_by' => $by?->id ?? auth()->id(),
                'refund_register_id' => $refundRegister,
                'notes' => trim(($locked->notes ? $locked->notes.' · ' : '').'Reembolso: '.$reason),
            ]);
            $payment->setRawAttributes($locked->getAttributes(), true);

            $payable = $locked->payable;
            $payable?->recalculatePaid();
            AuditLog::record('payment.refunded', $locked, 'Reembolso de $'.number_format($locked->amount, 0, ',', '.').($reason ? ": {$reason}" : ''));

            if ($voidSale && $payable instanceof Sale && ! $payable->isVoided()
                && ! $payable->payments()->where('status', PaymentStatus::Paid->value)->exists()) {
                app(SaleService::class)->markVoided($payable, $reason ?? 'Pago reembolsado', $by);
            }

            return $payment;
        });
    }

    /**
     * Corrige el método de un pago mal ingresado (p. ej. efectivo que era débito) sin anularlo.
     * No se permite si su caja ya se cerró: el arqueo de esa caja quedaría descuadrado.
     */
    public function changeMethod(Payment $payment, PaymentMethod|string $method, ?User $by = null): Payment
    {
        $method = $method instanceof PaymentMethod ? $method : PaymentMethod::from($method);

        return DB::transaction(function () use ($payment, $method, $by) {
            $locked = Payment::withoutGlobalScopes()->lockForUpdate()->findOrFail($payment->id);
            if ($locked->status !== PaymentStatus::Paid) {
                throw new BusinessRuleException('Solo se puede corregir un pago vigente.');
            }
            if ($locked->method === PaymentMethod::Flow || $method === PaymentMethod::Flow) {
                throw new BusinessRuleException('Los pagos en línea (Flow) no se cambian a mano.');
            }
            if ($locked->method === $method) {
                return $payment;
            }
            if ($locked->cash_register_id && CashRegister::withoutGlobalScopes()->whereKey($locked->cash_register_id)->whereNotNull('closed_at')->exists()) {
                throw new BusinessRuleException('Ese pago es de una caja ya cerrada: anúlalo y regístralo de nuevo en la caja de hoy.');
            }
            $before = $locked->method;
            $locked->update(['method' => $method]);
            $payment->setRawAttributes($locked->getAttributes(), true);
            AuditLog::record('payment.method_changed', $locked,
                'Pago de $'.number_format($locked->amount, 0, ',', '.')." corregido: de {$before->getLabel()} a {$method->getLabel()}"
                .($by ? " por {$by->name}" : ''));

            return $payment;
        });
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
