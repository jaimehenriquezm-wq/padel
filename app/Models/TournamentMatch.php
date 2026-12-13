<?php

namespace App\Models;

use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TournamentMatch extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['status' => 'pending', 'team1_games' => 0, 'team2_games' => 0, 'team1_sets' => 0, 'team2_sets' => 0, 'duration_minutes' => 60];

    protected function casts(): array
    {
        return [
            'stage' => MatchStage::class,
            'status' => MatchStatus::class,
            'score' => 'array',
            'scheduled_at' => 'datetime',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(TournamentCategory::class, 'tournament_category_id');
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(TournamentGroup::class, 'tournament_group_id');
    }

    public function court(): BelongsTo
    {
        return $this->belongsTo(Court::class)->withTrashed();
    }

    public function team1(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'team1_registration_id');
    }

    public function team2(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'team2_registration_id');
    }

    public function t1p1(): BelongsTo
    {
        return $this->belongsTo(User::class, 'team1_player1_id');
    }

    public function t1p2(): BelongsTo
    {
        return $this->belongsTo(User::class, 'team1_player2_id');
    }

    public function t2p1(): BelongsTo
    {
        return $this->belongsTo(User::class, 'team2_player1_id');
    }

    public function t2p2(): BelongsTo
    {
        return $this->belongsTo(User::class, 'team2_player2_id');
    }

    public function nextMatch(): BelongsTo
    {
        return $this->belongsTo(TournamentMatch::class, 'next_match_id');
    }

    public function teamName(int $side): string
    {
        $reg = $side === 1 ? $this->team1 : $this->team2;
        if ($reg) {
            return $reg->name();
        }
        $p1 = $side === 1 ? $this->t1p1 : $this->t2p1;
        $p2 = $side === 1 ? $this->t1p2 : $this->t2p2;
        $names = array_filter([$p1?->shortName(), $p2?->shortName()]);
        if ($names) {
            return implode(' / ', $names);
        }

        return $this->status === MatchStatus::Bye && $side === 2 ? 'Libre' : 'Por definir';
    }

    public function playerIds(int $side): array
    {
        return array_values(array_filter($side === 1
            ? [$this->team1_player1_id, $this->team1_player2_id]
            : [$this->team2_player1_id, $this->team2_player2_id]));
    }

    public function allPlayerIds(): array
    {
        return array_merge($this->playerIds(1), $this->playerIds(2));
    }

    public function isDone(): bool
    {
        return in_array($this->status, [MatchStatus::Finished, MatchStatus::Walkover, MatchStatus::Retired, MatchStatus::Bye], true);
    }

    /** "6-4 3-6 10-8" */
    public function scoreLine(): string
    {
        if ($this->status === MatchStatus::Walkover) {
            return 'W.O.';
        }
        if (! $this->score) {
            return '';
        }

        return collect($this->score)->map(fn ($s) => ($s[0] ?? 0).'-'.($s[1] ?? 0))->implode('  ')
            .($this->status === MatchStatus::Retired ? ' (ret.)' : '');
    }

    public function roundLabel(): string
    {
        if ($this->stage === MatchStage::Group) {
            return ($this->group?->name ?? 'Grupo').' · Fecha '.$this->round;
        }
        if ($this->stage === MatchStage::Americano) {
            return 'Ronda '.$this->round;
        }
        $total = (int) static::withoutGlobalScopes()->where('tournament_category_id', $this->tournament_category_id)
            ->where('stage', $this->stage->value)->max('round');
        $fromEnd = $total - $this->round;
        $name = match ($fromEnd) {
            0 => 'Final',
            1 => 'Semifinal',
            2 => 'Cuartos de final',
            3 => 'Octavos de final',
            4 => 'Dieciseisavos',
            default => 'Ronda '.$this->round,
        };

        return $this->stage === MatchStage::Consolation ? 'Consolación · '.$name : $name;
    }
}
