<?php

namespace App\Models;

use App\Enums\TournamentStatus;
use App\Enums\TournamentType;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class Tournament extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['type' => 'tournament', 'status' => 'draft', 'is_public' => true, 'awards_ranking' => true];

    protected static function booted(): void
    {
        static::saving(function (Tournament $t) {
            if (blank($t->slug)) {
                $base = Str::slug($t->name) ?: 'torneo';
                $slug = $base;
                $i = 2;
                while (static::withoutGlobalScopes()->where('club_id', $t->club_id)->where('slug', $slug)->where('id', '!=', $t->id ?? 0)->exists()) {
                    $slug = $base.'-'.$i++;
                }
                $t->slug = $slug;
            }
        });
    }

    protected function casts(): array
    {
        return [
            'starts_on' => 'date',
            'ends_on' => 'date',
            'registration_closes_at' => 'datetime',
            'is_public' => 'boolean',
            'awards_ranking' => 'boolean',
            'status' => TournamentStatus::class,
            'type' => TournamentType::class,
        ];
    }

    public function getRouteKeyName(): string
    {
        return 'slug';
    }

    public function categories(): HasMany
    {
        return $this->hasMany(TournamentCategory::class)->orderBy('sort')->orderBy('id');
    }

    public function matches(): HasManyThrough
    {
        return $this->hasManyThrough(TournamentMatch::class, TournamentCategory::class);
    }

    public function registrations(): HasManyThrough
    {
        return $this->hasManyThrough(TournamentRegistration::class, TournamentCategory::class);
    }

    public function organizer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'organizer_id');
    }

    public function scopePublic(Builder $q): Builder
    {
        return $q->where('is_public', true)->where('status', '!=', TournamentStatus::Draft->value);
    }

    public function coverUrl(): ?string
    {
        return $this->cover_path ? Storage::disk('public')->url($this->cover_path) : null;
    }

    public function registrationOpen(): bool
    {
        return $this->status === TournamentStatus::Registration
            && ($this->registration_closes_at === null || $this->registration_closes_at->isFuture());
    }

    public function dateRange(): string
    {
        if (! $this->ends_on || $this->ends_on->isSameDay($this->starts_on)) {
            return $this->starts_on->translatedFormat('j \d\e F Y');
        }

        return $this->starts_on->translatedFormat('j M').' al '.$this->ends_on->translatedFormat('j M Y');
    }
}
