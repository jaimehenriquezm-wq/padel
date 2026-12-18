<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Partido de un interclub: pareja del club contra pareja rival (sólo nombres). */
class InterclubMatch extends Model
{
    use BelongsToClub;

    public const US = 'us';

    public const THEM = 'them';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['scheduled_at' => 'datetime'];
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(TournamentCategory::class, 'tournament_category_id');
    }

    public function registration(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'tournament_registration_id');
    }

    /** Nombre de la pareja del club: la inscrita o el texto libre. */
    public function ourName(): string
    {
        return $this->registration?->name() ?? ($this->our_names ?: 'Pareja por definir');
    }
}
