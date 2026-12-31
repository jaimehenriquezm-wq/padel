<?php

namespace App\Models;

use App\Casts\UppercaseName;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ReservationParticipant extends Model
{
    public $timestamps = false;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['name' => UppercaseName::class, 'attended' => 'boolean', 'slot' => 'integer', 'discount' => 'integer', 'paid' => 'integer'];
    }

    public function reservation(): BelongsTo
    {
        return $this->belongsTo(Reservation::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function recalculatePaid(): void
    {
        $this->paid = (int) $this->payments()->where('status', 'paid')->sum('amount');
        $this->saveQuietly();
    }

    public function displayName(): string
    {
        return $this->user?->name ?? $this->name ?? 'Invitado';
    }
}
