<?php

namespace App\Models;

use App\Enums\PaymentMethod;
use App\Enums\SettlementStatus;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CoachSettlement extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['status' => 'draft', 'adjustments' => 0];

    protected function casts(): array
    {
        return [
            'period_start' => 'date',
            'period_end' => 'date',
            'paid_at' => 'datetime',
            'hours' => 'float',
            'status' => SettlementStatus::class,
            'payment_method' => PaymentMethod::class,
        ];
    }

    public function coach(): BelongsTo
    {
        return $this->belongsTo(User::class, 'coach_id');
    }

    public function payer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'paid_by');
    }
}
