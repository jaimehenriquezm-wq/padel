<?php

namespace App\Models;

use App\Enums\CoachPayMode;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CoachProfile extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['pay_mode' => 'hourly', 'rate' => 0, 'class_price' => 0, 'active' => true];

    protected function casts(): array
    {
        return ['pay_mode' => CoachPayMode::class, 'percentage' => 'float', 'active' => 'boolean'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Lo que le corresponde al profesor por una clase. */
    public function amountFor(int $minutes, int $charged): int
    {
        return match ($this->pay_mode) {
            CoachPayMode::Hourly => (int) round($this->rate * $minutes / 60),
            CoachPayMode::PerDay => 0, // se calcula por días distintos en la liquidación
            CoachPayMode::PerClass => (int) $this->rate,
            CoachPayMode::Percentage => (int) round($charged * ($this->percentage ?? 0) / 100),
            CoachPayMode::CourtRent => 0,
        };
    }
}
