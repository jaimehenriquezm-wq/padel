<?php

namespace App\Models;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Payment extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['status' => 'paid'];

    protected function casts(): array
    {
        return [
            'paid_at' => 'datetime',
            'refunded_at' => 'datetime',
            'method' => PaymentMethod::class,
            'status' => PaymentStatus::class,
            'gateway_payload' => 'array',
        ];
    }

    public function payable(): MorphTo
    {
        return $this->morphTo();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function receiver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by');
    }

    public function cashRegister(): BelongsTo
    {
        return $this->belongsTo(CashRegister::class);
    }

    public function concept(): string
    {
        return match (true) {
            $this->payable instanceof Reservation => 'Reserva · '.$this->payable->court?->name.' '.$this->payable->starts_at->format('d/m H:i'),
            $this->payable instanceof TournamentRegistration => 'Inscripción · '.$this->payable->category?->tournament?->name,
            $this->payable instanceof Sale => 'Venta · '.$this->payable->concept,
            default => $this->notes ?? 'Pago',
        };
    }

    /** Quién pagó: el usuario del pago, el jugador de la reserva, el cliente de la venta o la pareja inscrita. */
    public function payerName(): ?string
    {
        if ($this->user) {
            return $this->user->name;
        }
        if ($this->reservation_participant_id && $this->participant) {
            return $this->participant->displayName();
        }

        return match (true) {
            $this->payable instanceof Reservation => $this->payable->user?->name ?? $this->payable->guest_name,
            $this->payable instanceof Sale => $this->payable->user?->name ?? $this->payable->customer_name,
            $this->payable instanceof TournamentRegistration => $this->payable->name(),
            default => null,
        };
    }

    public function conceptGroup(): string
    {
        return match (true) {
            $this->payable instanceof Reservation && $this->payable->coach_id !== null => 'Clases',
            $this->payable instanceof Reservation => 'Canchas',
            $this->payable instanceof TournamentRegistration => 'Torneos',
            $this->payable instanceof Sale => 'Mesón',
            default => 'Otros',
        };
    }

    public function participant(): BelongsTo
    {
        return $this->belongsTo(ReservationParticipant::class, 'reservation_participant_id');
    }
}
