<?php

namespace App\Models;

use App\Enums\CourtStatus;
use App\Enums\WallType;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Court extends Model
{
    use BelongsToClub, SoftDeletes;

    protected $guarded = ['id'];

    protected $attributes = ['status' => 'active', 'wall_type' => 'glass', 'indoor' => false, 'is_single' => false, 'has_lighting' => true, 'lighting_surcharge' => 0];

    protected function casts(): array
    {
        return [
            'indoor' => 'boolean',
            'is_single' => 'boolean',
            'has_lighting' => 'boolean',
            'status' => CourtStatus::class,
            'wall_type' => WallType::class,
            'durations' => 'array',
        ];
    }

    public function scopeActive(Builder $q): Builder
    {
        return $q->where('status', CourtStatus::Active->value);
    }

    public function scopeOrdered(Builder $q): Builder
    {
        return $q->orderBy('sort')->orderBy('name');
    }

    public function reservations(): HasMany
    {
        return $this->hasMany(Reservation::class);
    }

    public function blocks(): HasMany
    {
        return $this->hasMany(CourtBlock::class);
    }

    public function rates(): HasMany
    {
        return $this->hasMany(Rate::class);
    }

    public function description(): string
    {
        return collect([
            $this->indoor ? 'Techada' : 'Al aire libre',
            $this->wall_type?->getLabel(),
            $this->is_single ? 'Single' : null,
        ])->filter()->implode(' · ');
    }
}
