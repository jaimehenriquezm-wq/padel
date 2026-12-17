<?php

namespace App\Services\Tournament;

use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use Illuminate\Support\Facades\DB;

/** Carga resultados y hace avanzar la llave. */
class MatchResultService
{
    /**
     * @param  array<int, array{0:int, 1:int}>  $sets  ej. [[6,4],[3,6],[10,8]]; en americano un solo «set» con los puntos
     * @param  string  $status  finished | retired | walkover
     * @param  int|null  $winner  obligatorio en retiro y W.O.
     */
    public function record(TournamentMatch $match, array $sets, string $status = 'finished', ?int $winner = null, ?string $notes = null): TournamentMatch
    {
        $status = MatchStatus::from($status);
        if ($match->status === MatchStatus::Bye) {
            throw new BusinessRuleException('Este partido es un pase directo.');
        }
        if (! $match->playerIds(1) || ! $match->playerIds(2)) {
            throw new BusinessRuleException('Faltan equipos en este partido.');
        }
        $this->assertEditable($match);

        $sets = array_values(array_filter(array_map(fn ($s) => [(int) ($s[0] ?? 0), (int) ($s[1] ?? 0)], $sets), fn ($s) => $s[0] + $s[1] > 0));
        $t1Sets = $t2Sets = $t1Games = $t2Games = 0;
        foreach ($sets as [$a, $b]) {
            if ($a === $b && $status === MatchStatus::Finished && ! $match->category->isPointsBased()) {
                throw new BusinessRuleException('Un set no puede terminar empatado.');
            }
            $t1Games += $a;
            $t2Games += $b;
            if ($a > $b) {
                $t1Sets++;
            } elseif ($b > $a) {
                $t2Sets++;
            }
        }

        if ($status === MatchStatus::Finished) {
            if (! $sets) {
                throw new BusinessRuleException('Ingresa el marcador.');
            }
            if ($match->category->isPointsBased()) {
                $winner = $t1Games === $t2Games ? null : ($t1Games > $t2Games ? 1 : 2);
                // Empate: en americanos rotativos y en cualquier americano por tiempo (cuenta como jugado, sin ganador).
                if ($winner === null && $match->stage !== MatchStage::Americano && ! $match->category->isTimed()) {
                    throw new BusinessRuleException('El partido no puede quedar empatado.');
                }
            } else {
                if ($t1Sets === $t2Sets) {
                    throw new BusinessRuleException('El marcador no define un ganador.');
                }
                $winner = $t1Sets > $t2Sets ? 1 : 2;
            }
        } elseif (! in_array($winner, [1, 2], true)) {
            throw new BusinessRuleException('Indica qué pareja gana por '.($status === MatchStatus::Walkover ? 'W.O.' : 'retiro').'.');
        }

        return DB::transaction(function () use ($match, $sets, $status, $winner, $t1Sets, $t2Sets, $t1Games, $t2Games, $notes) {
            $match->update([
                'score' => $status === MatchStatus::Walkover ? null : $sets,
                'status' => $status,
                'winner' => $winner,
                'team1_sets' => $t1Sets, 'team2_sets' => $t2Sets,
                'team1_games' => $t1Games, 'team2_games' => $t2Games,
                'finished_at' => now(),
                'notes' => $notes ?? $match->notes,
            ]);
            $this->advance($match->refresh());
            AuditLog::record('match.result', $match, $match->teamName(1).' vs '.$match->teamName(2).': '.$match->scoreLine());

            return $match;
        });
    }

    public function start(TournamentMatch $match): TournamentMatch
    {
        if ($match->isDone()) {
            throw new BusinessRuleException('El partido ya terminó.');
        }
        $match->update(['status' => MatchStatus::InPlay, 'started_at' => now()]);

        return $match;
    }

    /**
     * Americano por tiempo: «Iniciar ronda N». Pone en juego los partidos de la ronda que tienen a sus dos
     * parejas y marca la hora de inicio, desde la que corre el cronómetro. Volver a iniciarla reinicia el cronómetro.
     *
     * @return int partidos iniciados
     */
    public function startRound(TournamentCategory $category, int $round): int
    {
        if (! $category->isPointsBased()) {
            throw new BusinessRuleException('Sólo los americanos se juegan por rondas con cronómetro.');
        }
        $stage = $category->isIndividual() ? MatchStage::Americano : MatchStage::Group;
        $matches = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)
            ->where('stage', $stage->value)->where('round', $round)->get();
        if ($matches->isEmpty()) {
            throw new BusinessRuleException("La ronda {$round} no existe.");
        }
        $open = $matches->reject(fn (TournamentMatch $m) => $m->isDone())->filter(fn (TournamentMatch $m) => $m->playerIds(1) && $m->playerIds(2));
        if ($open->isEmpty()) {
            throw new BusinessRuleException("La ronda {$round} ya terminó.");
        }
        $now = now();
        DB::transaction(function () use ($open, $now) {
            foreach ($open as $m) {
                $m->update(['status' => MatchStatus::InPlay, 'started_at' => $now]);
            }
        });
        AuditLog::record('round.started', $category, "Ronda {$round} iniciada: ".$category->tournament->name.' · '.$category->name);

        return $open->count();
    }

    /** Marcador parcial en vivo (sin cerrar el partido). */
    public function live(TournamentMatch $match, array $sets): TournamentMatch
    {
        if ($match->isDone()) {
            throw new BusinessRuleException('El partido ya terminó: corrige el resultado final en vez del marcador en vivo.');
        }
        if (! $match->playerIds(1) || ! $match->playerIds(2)) {
            throw new BusinessRuleException('Faltan equipos en este partido.');
        }
        $this->assertEditable($match);
        $sets = array_map(fn ($s) => [(int) ($s[0] ?? 0), (int) ($s[1] ?? 0)], $sets);
        $match->update([
            'score' => $sets,
            'status' => MatchStatus::InPlay,
            'started_at' => $match->started_at ?? now(),
            'team1_games' => array_sum(array_column($sets, 0)),
            'team2_games' => array_sum(array_column($sets, 1)),
        ]);

        return $match;
    }

    public function bye(TournamentMatch $match, int $side): void
    {
        $match->update(['status' => MatchStatus::Bye, 'winner' => $side, 'finished_at' => now()]);
        $this->advance($match->refresh());
    }

    /** Borra el resultado (si la ronda siguiente aún no se jugó). */
    public function clear(TournamentMatch $match): TournamentMatch
    {
        $this->assertEditable($match);
        DB::transaction(function () use ($match) {
            foreach ([[$match->next_match_id, $match->next_slot], [$match->loser_next_match_id, $match->loser_next_slot]] as [$id, $slot]) {
                if ($id && ($next = TournamentMatch::withoutGlobalScopes()->find($id))) {
                    app(DrawService::class)->assignTeam($next, $slot, null);
                    $next->update(['status' => MatchStatus::Pending, 'winner' => null]);
                }
            }
            $match->update(['score' => null, 'status' => $match->scheduled_at ? MatchStatus::Scheduled : MatchStatus::Pending, 'winner' => null,
                'team1_sets' => 0, 'team2_sets' => 0, 'team1_games' => 0, 'team2_games' => 0, 'finished_at' => null]);
        });

        return $match;
    }

    protected function assertEditable(TournamentMatch $match): void
    {
        foreach ([$match->next_match_id, $match->loser_next_match_id] as $id) {
            $next = $id ? TournamentMatch::withoutGlobalScopes()->find($id) : null;
            if ($next && in_array($next->status, [MatchStatus::Finished, MatchStatus::Walkover, MatchStatus::Retired, MatchStatus::InPlay], true)) {
                throw new BusinessRuleException('El partido siguiente ya se jugó; corrige primero ese resultado.');
            }
        }
    }

    /** Lleva al ganador al partido siguiente y al perdedor a la consolación. */
    protected function advance(TournamentMatch $match): void
    {
        if (! $match->winner) {
            return;
        }
        $draw = app(DrawService::class);
        $winnerReg = $match->winner === 1 ? $match->team1_registration_id : $match->team2_registration_id;
        $loserReg = $match->winner === 1 ? $match->team2_registration_id : $match->team1_registration_id;

        if ($match->next_match_id && ($next = TournamentMatch::withoutGlobalScopes()->find($match->next_match_id))) {
            $draw->assignTeam($next, $match->next_slot, $winnerReg);
            $this->refreshReadiness($next->refresh());
        }

        if ($match->loser_next_match_id && $loserReg && ($cons = TournamentMatch::withoutGlobalScopes()->find($match->loser_next_match_id))) {
            $draw->assignTeam($cons, $match->loser_next_slot, $loserReg);
            $cons->refresh();
            $feeders = TournamentMatch::withoutGlobalScopes()->where('loser_next_match_id', $cons->id)->count();
            if ($feeders === 1) {
                $this->bye($cons, $match->loser_next_slot);
            } else {
                $this->refreshReadiness($cons);
            }
        }
    }

    protected function refreshReadiness(TournamentMatch $m): void
    {
        if ($m->isDone()) {
            return;
        }
        $ready = $m->playerIds(1) && $m->playerIds(2);
        $m->update(['status' => $ready && $m->scheduled_at ? MatchStatus::Scheduled : MatchStatus::Pending]);
    }
}
