<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Partido de un interclub entre una pareja del equipo 1 y una del equipo 2. */
class InterclubMatch extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['scheduled_at' => 'datetime', 'winner' => 'integer'];
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function team1(): BelongsTo
    {
        return $this->belongsTo(InterclubTeam::class, 'team1_id');
    }

    public function team2(): BelongsTo
    {
        return $this->belongsTo(InterclubTeam::class, 'team2_id');
    }

    public function pair1(): BelongsTo
    {
        return $this->belongsTo(InterclubPair::class, 'pair1_id');
    }

    public function pair2(): BelongsTo
    {
        return $this->belongsTo(InterclubPair::class, 'pair2_id');
    }

    public function registration1(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'team1_registration_id');
    }

    public function registration2(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'team2_registration_id');
    }

    /** Nombre de la pareja de un lado: la inscrita en la nómina o el texto libre. */
    public function pairName(int $side): string
    {
        if ($pair = $side === 1 ? $this->pair1 : $this->pair2) {
            return $pair->label();
        }
        $reg = $side === 1 ? $this->registration1 : $this->registration2;

        return $reg?->name() ?? (($side === 1 ? $this->team1_names : $this->team2_names) ?: 'Pareja por definir');
    }

    public function summary(): string
    {
        return "{$this->pairName(1)} ({$this->team1?->name}) vs {$this->pairName(2)} ({$this->team2?->name})";
    }
}
