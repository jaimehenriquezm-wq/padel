<?php

namespace App\Models;

use App\Enums\CategoryFormat;
use App\Enums\CategoryGender;
use App\Enums\RegistrationStatus;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TournamentCategory extends Model
{
    use BelongsToClub;

    public const DEFAULT_MATCH_FORMAT = [
        'sets' => 3,            // al mejor de 3
        'games_per_set' => 6,
        'golden_point' => true,
        'super_tiebreak' => true, // tercer set como súper tie-break
        'tiebreak_points' => 11,  // a cuántos puntos se juega el súper tie-break
        'americano_points' => 24, // americano/mexicano: puntos por partido
        'mode' => 'points',       // americanos: 'points' (a N puntos) | 'time' (rondas por tiempo)
        'minutes' => 20,          // americanos por tiempo: minutos por ronda
    ];

    public const DEFAULT_TIEBREAKERS = ['wins', 'head_to_head', 'set_diff', 'game_diff', 'games_for'];

    /** Americanos: ganados → diferencia de puntos → enfrentamiento directo → puntos a favor. */
    public const AMERICANO_TIEBREAKERS = ['wins', 'game_diff', 'head_to_head', 'games_for'];

    /** Criterios de desempate disponibles. */
    public const TIEBREAKER_RULES = ['wins', 'points', 'head_to_head', 'set_diff', 'game_diff', 'games_for'];

    /** Tamaño base de grupo para categorías nuevas: grupos de 3 y, si no cuadra, algunos de 4. */
    public const DEFAULT_GROUP_SIZE = 3;

    protected $guarded = ['id'];

    protected $attributes = ['gender' => 'open', 'status' => 'registration', 'group_size' => self::DEFAULT_GROUP_SIZE, 'qualifiers_per_group' => 2, 'price' => 0, 'has_consolation' => false];

    protected function casts(): array
    {
        return [
            'format' => CategoryFormat::class,
            'gender' => CategoryGender::class,
            'match_format' => 'array',
            'mixed_levels' => 'array',
            'tiebreakers' => 'array',
            'has_consolation' => 'boolean',
        ];
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function registrations(): HasMany
    {
        return $this->hasMany(TournamentRegistration::class);
    }

    public function activeRegistrations(): HasMany
    {
        return $this->registrations()->whereIn('status', [RegistrationStatus::Pending->value, RegistrationStatus::Confirmed->value]);
    }

    public function groups(): HasMany
    {
        return $this->hasMany(TournamentGroup::class)->orderBy('sort');
    }

    public function matches(): HasMany
    {
        return $this->hasMany(TournamentMatch::class);
    }

    public function draws(): HasMany
    {
        return $this->hasMany(Draw::class)->latest();
    }

    public function matchFormat(string $key): mixed
    {
        return ($this->match_format ?? [])[$key] ?? self::DEFAULT_MATCH_FORMAT[$key];
    }

    public function tiebreakerOrder(): array
    {
        $order = array_values(array_intersect($this->tiebreakers ?: [], self::TIEBREAKER_RULES));

        return $order ?: self::defaultTiebreakers($this->format);
    }

    public static function defaultTiebreakers(?CategoryFormat $format): array
    {
        return in_array($format, [CategoryFormat::Americano, CategoryFormat::Mexicano, CategoryFormat::FixedAmericano], true)
            ? self::AMERICANO_TIEBREAKERS
            : self::DEFAULT_TIEBREAKERS;
    }

    /** Nombre en español de cada criterio de desempate (en americanos se habla de puntos, no de games). */
    public static function tiebreakerLabels(bool $pointsBased): array
    {
        return [
            'wins' => 'Partidos ganados',
            'points' => $pointsBased ? 'Puntos totales' : 'Puntos de tabla',
            'head_to_head' => 'Enfrentamiento directo',
            'set_diff' => 'Diferencia de sets',
            'game_diff' => $pointsBased ? 'Diferencia de puntos' : 'Diferencia de games',
            'games_for' => $pointsBased ? 'Puntos a favor' : 'Games a favor',
        ];
    }

    /** Americano por tiempo: las rondas duran «minutes» minutos y pueden terminar empatadas. */
    public function isTimed(): bool
    {
        return $this->isPointsBased() && $this->matchFormat('mode') === 'time';
    }

    public function isIndividual(): bool
    {
        return in_array($this->format, [CategoryFormat::Americano, CategoryFormat::Mexicano], true);
    }

    public function isPointsBased(): bool
    {
        return in_array($this->format, [CategoryFormat::Americano, CategoryFormat::Mexicano, CategoryFormat::FixedAmericano], true);
    }

    /** Inscripción en línea abierta en esta categoría: la del torneo y sin cuadro sorteado. */
    public function registrationOpen(): bool
    {
        return ! $this->matches()->withoutGlobalScopes()->exists() && $this->tournament->registrationOpen();
    }

    /** Cupos libres; null = sin cupo (se inscriben todas las parejas). */
    public function spotsLeft(): ?int
    {
        return $this->capacity ? max(0, $this->capacity - $this->activeRegistrations()->count()) : null;
    }

    public function fullName(): string
    {
        return trim($this->name.' · '.$this->gender->getLabel());
    }
}
