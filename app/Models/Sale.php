<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;

/** Venta simple de mesón: arriendo de paletas, pelotas, bebidas. */
class Sale extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['quantity' => 1, 'paid' => 0];

    protected function casts(): array
    {
        return ['sold_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function seller(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sold_by');
    }

    public function payments(): MorphMany
    {
        return $this->morphMany(Payment::class, 'payable');
    }

    /** Nombre del comprador: el jugador asociado, el nombre anotado o «Cliente ocasional». */
    public function customerName(): string
    {
        return $this->user?->name ?? $this->customer_name ?? 'Cliente ocasional';
    }

    public function balance(): int
    {
        return max(0, $this->amountDue() - (int) $this->paid);
    }

    public function amountDue(): int
    {
        return (int) $this->total;
    }

    public function recalculatePaid(): void
    {
        $this->paid = (int) $this->payments()->where('status', 'paid')->sum('amount');
        $this->saveQuietly();
    }
}
