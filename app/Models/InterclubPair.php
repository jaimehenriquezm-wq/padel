<?php

namespace App\Models;

use App\Casts\UppercaseName;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Pareja numerada de un equipo en una categoría del interclub. */
class InterclubPair extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['names' => UppercaseName::class];
    }

    public function team(): BelongsTo
    {
        return $this->belongsTo(InterclubTeam::class, 'team_id');
    }

    public function registration(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'tournament_registration_id');
    }

    /** «Pareja 3 · Pérez / Soto» (sin nombres, sólo «Pareja 3»). */
    public function label(): string
    {
        $names = $this->registration?->name() ?? $this->names;

        return "Pareja {$this->number}".($names ? " · {$names}" : '');
    }
}
