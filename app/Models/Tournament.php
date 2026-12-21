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

    protected $attributes = ['type' => 'tournament', 'status' => 'draft', 'is_public' => true, 'awards_ranking' => true, 'ranking_multiplier' => 100, 'allow_unavailability' => true, 'unavailability_mode' => 'simple', 'require_accounts' => true];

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
            'ranking_multiplier' => 'integer',
            'is_home' => 'boolean',
            'matches_per_pair' => 'integer',
            'allow_unavailability' => 'boolean',
            'unavailability_until' => 'datetime',
            'require_accounts' => 'boolean',
            'schedule_options' => 'array',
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

    /** Canchas temporales de otros clubes que se usan sólo en este torneo. */
    public function venueCourts(): HasMany
    {
        return $this->hasMany(Court::class)->withoutGlobalScope(Court::PERMANENT)->orderBy('sort')->orderBy('id');
    }

    /** Días del torneo (Y-m-d), de starts_on a ends_on. */
    public function days(): array
    {
        $days = [];
        $end = $this->ends_on && $this->ends_on->gte($this->starts_on) ? $this->ends_on : $this->starts_on;
        for ($d = $this->starts_on->copy(); $d->lte($end) && count($days) < 31; $d = $d->addDay()) {
            $days[] = $d->format('Y-m-d');
        }

        return $days;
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

    /**
     * Inscripción en línea abierta: el torneo recibe inscripciones (o ya se juega alguna categoría),
     * no pasó la fecha de cierre y queda al menos una categoría sin sortear.
     * Cada categoría, además, se cierra al sortearse (TournamentCategory::registrationOpen).
     */
    public function registrationOpen(): bool
    {
        if ($this->type === TournamentType::Interclub) {
            return false; // en el interclub el club designa sus parejas: sólo se inscriben a mano
        }

        return in_array($this->status, [TournamentStatus::Registration, TournamentStatus::InProgress], true)
            && ($this->registration_closes_at === null || $this->registration_closes_at->isFuture())
            && TournamentCategory::withoutGlobalScopes()->where('tournament_id', $this->id)
                ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('tournament_matches')
                    ->whereColumn('tournament_matches.tournament_category_id', 'tournament_categories.id'))
                ->exists();
    }

    /** Visible para el visitante: público y no en borrador; el personal con tournaments.view puede previsualizarlo. */
    public function visibleTo(?User $user): bool
    {
        return ($this->is_public && $this->status !== TournamentStatus::Draft)
            || (bool) $user?->hasPermission('tournaments.view', $this->club_id);
    }

    public function dateRange(): string
    {
        if (! $this->ends_on || $this->ends_on->isSameDay($this->starts_on)) {
            return $this->starts_on->translatedFormat('j \d\e F Y');
        }

        return $this->starts_on->translatedFormat('j M').' al '.$this->ends_on->translatedFormat('j M Y');
    }
}
