<?php

namespace App\Models;

use App\Enums\CategoryGender;
use App\Enums\StageReached;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RankingPoint extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'awarded_on' => 'date',
            'expires_on' => 'date',
            'stage_reached' => StageReached::class,
            'gender' => CategoryGender::class,
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(TournamentCategory::class, 'tournament_category_id');
    }

    public function scopeValid(Builder $q): Builder
    {
        return $q->where(fn ($w) => $w->whereNull('expires_on')->orWhere('expires_on', '>=', today()));
    }
}
