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

    /** Global scope que oculta las canchas temporales de torneos (de otros clubes). */
    public const PERMANENT = 'permanent';

    protected $guarded = ['id'];

    /**
     * Las canchas de otros clubes que agrega un torneo (tournament_id no nulo) no existen para reservas,
     * grilla, tarifas ni la página pública: sólo las ve la programación de su torneo (withoutGlobalScope).
     */
    protected static function booted(): void
    {
        static::addGlobalScope(self::PERMANENT, fn (Builder $q) => $q->whereNull($q->getModel()->getTable().'.tournament_id'));
    }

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

    public function isTemporary(): bool
    {
        return $this->tournament_id !== null;
    }

    /** «Cancha 1» o, si es de otro club, «Cancha 1 · Club Norte». */
    public function label(): string
    {
        return $this->venue ? $this->name.' · '.$this->venue : $this->name;
    }

    public function reservations(): HasMany
    {
        return $this->hasMany(Reservation::class);
    }

    public function blocks(): HasMany
    {
        return $this->hasMany(CourtBlock::class);
    }

    public function tournamentMatches(): HasMany
    {
        return $this->hasMany(TournamentMatch::class);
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
