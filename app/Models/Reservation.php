<?php

namespace App\Models;

use App\Enums\ReservationStatus;
use App\Enums\ReservationType;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class Reservation extends Model
{
    use BelongsToClub;

    /** Estados que ocupan la cancha. */
    public const BLOCKING_STATUSES = ['pending', 'confirmed', 'played', 'no_show'];

    /** Estados que generan ingreso o deuda. */
    public const BILLABLE_STATUSES = ['pending', 'confirmed', 'played', 'no_show', 'late_cancelled'];

    protected $guarded = ['id'];

    protected $attributes = ['type' => 'normal', 'status' => 'pending', 'list_price' => 0, 'discount' => 0, 'total' => 0, 'paid' => 0, 'cancellation_charge' => 0];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'status' => ReservationStatus::class,
            'type' => ReservationType::class,
        ];
    }

    public function court(): BelongsTo
    {
        return $this->belongsTo(Court::class)->withTrashed();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function coach(): BelongsTo
    {
        return $this->belongsTo(User::class, 'coach_id');
    }

    public function classGroup(): BelongsTo
    {
        return $this->belongsTo(ClassGroup::class);
    }

    public function series(): BelongsTo
    {
        return $this->belongsTo(ReservationSeries::class, 'series_id');
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function participants(): HasMany
    {
        return $this->hasMany(ReservationParticipant::class);
    }

    public function payments(): MorphMany
    {
        return $this->morphMany(Payment::class, 'payable');
    }

    public function scopeBlocking(Builder $q): Builder
    {
        return $q->whereIn('status', self::BLOCKING_STATUSES);
    }

    public function scopeOverlapping(Builder $q, $start, $end): Builder
    {
        return $q->where('starts_at', '<', $end)->where('ends_at', '>', $start);
    }

    public function minutes(): int
    {
        return (int) $this->starts_at->diffInMinutes($this->ends_at);
    }

    /** Lo que se debe cobrar según el estado (una cancelación tardía cobra el cargo). */
    public function amountDue(): int
    {
        return match ($this->status) {
            ReservationStatus::Cancelled => 0,
            ReservationStatus::LateCancelled => (int) $this->cancellation_charge,
            default => (int) $this->total,
        };
    }

    public function balance(): int
    {
        return max(0, $this->amountDue() - (int) $this->paid);
    }

    public function holderName(): string
    {
        return $this->user?->name ?? $this->guest_name ?? 'Sin titular';
    }

    public function holderPhone(): ?string
    {
        return $this->user?->phone ?? $this->guest_phone;
    }

    public function recalculatePaid(): void
    {
        $this->paid = (int) $this->payments()->where('status', 'paid')->sum('amount');
        if ($this->status === ReservationStatus::Pending && $this->paid > 0) {
            $this->status = ReservationStatus::Confirmed;
        }
        $this->saveQuietly();
    }

    public function isCancelled(): bool
    {
        return in_array($this->status, [ReservationStatus::Cancelled, ReservationStatus::LateCancelled], true);
    }
}
