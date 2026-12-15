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
        'super_tiebreak' => true, // tercer set como súper tie-break a 10
        'americano_points' => 24, // americano/mexicano: puntos por partido
    ];

    public const DEFAULT_TIEBREAKERS = ['wins', 'head_to_head', 'set_diff', 'game_diff', 'games_for'];

    protected $guarded = ['id'];

    protected $attributes = ['gender' => 'open', 'status' => 'registration', 'group_size' => 4, 'qualifiers_per_group' => 2, 'capacity' => 16, 'price' => 0, 'has_consolation' => false];

    protected function casts(): array
    {
        return [
            'format' => CategoryFormat::class,
            'gender' => CategoryGender::class,
            'match_format' => 'array',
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
        return $this->tiebreakers ?: self::DEFAULT_TIEBREAKERS;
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

    public function spotsLeft(): int
    {
        return max(0, $this->capacity - $this->activeRegistrations()->count());
    }

    public function fullName(): string
    {
        return trim($this->name.' · '.$this->gender->getLabel());
    }
}
