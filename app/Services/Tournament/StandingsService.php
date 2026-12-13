<?php

namespace App\Services\Tournament;

use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Models\TournamentCategory;
use App\Models\TournamentGroup;
use App\Models\TournamentMatch;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Tablas de posiciones.
 * - Por equipos (grupos, todos contra todos, americano de parejas fijas): partidos ganados y desempates.
 * - Individual (americano y mexicano): juegos/puntos ganados por cada jugador.
 */
class StandingsService
{
    /** @return array<int, array> filas ordenadas, con 'position' */
    public function forGroup(TournamentGroup $group): array
    {
        $category = $group->category;
        $teams = $group->registrations()->get();
        $matches = $group->matches()->get();

        return $this->teamTable($category, $teams, $matches);
    }

    /** Tabla de toda la categoría (todos contra todos o americano de parejas fijas). */
    public function forCategory(TournamentCategory $category): array
    {
        $teams = $category->activeRegistrations()->with(['player1', 'player2'])->get();
        $matches = $category->matches()->whereIn('stage', [MatchStage::Group->value, MatchStage::Americano->value])->get();

        return $this->teamTable($category, $teams, $matches);
    }

    public function teamTable(TournamentCategory $category, Collection $teams, Collection $matches): array
    {
        $rows = [];
        foreach ($teams as $t) {
            $rows[$t->id] = [
                'registration_id' => $t->id,
                'name' => $t->name(),
                'full_name' => $t->fullName(),
                'played' => 0, 'won' => 0, 'lost' => 0,
                'sets_for' => 0, 'sets_against' => 0,
                'games_for' => 0, 'games_against' => 0,
                'points' => 0,
            ];
        }

        $pointsBased = $category->isPointsBased();
        foreach ($matches as $m) {
            if (! in_array($m->status, [MatchStatus::Finished, MatchStatus::Walkover, MatchStatus::Retired], true)) {
                continue;
            }
            $a = $m->team1_registration_id;
            $b = $m->team2_registration_id;
            if (! isset($rows[$a], $rows[$b])) {
                continue;
            }
            foreach ([[$a, 1], [$b, 2]] as [$id, $side]) {
                $rows[$id]['played']++;
                $won = $m->winner === $side;
                $rows[$id][$won ? 'won' : 'lost']++;
                $rows[$id]['sets_for'] += $side === 1 ? $m->team1_sets : $m->team2_sets;
                $rows[$id]['sets_against'] += $side === 1 ? $m->team2_sets : $m->team1_sets;
                $rows[$id]['games_for'] += $side === 1 ? $m->team1_games : $m->team2_games;
                $rows[$id]['games_against'] += $side === 1 ? $m->team2_games : $m->team1_games;
                $rows[$id]['points'] += $pointsBased ? ($side === 1 ? $m->team1_games : $m->team2_games) : ($won ? 1 : 0);
            }
        }

        $order = $category->tiebreakerOrder();
        $rows = array_values($rows);
        usort($rows, fn ($x, $y) => $this->compare($x, $y, $order, $matches, $pointsBased));

        foreach ($rows as $i => &$r) {
            $r['position'] = $i + 1;
            $r['set_diff'] = $r['sets_for'] - $r['sets_against'];
            $r['game_diff'] = $r['games_for'] - $r['games_against'];
        }

        return $rows;
    }

    protected function compare(array $x, array $y, array $order, Collection $matches, bool $pointsBased): int
    {
        $primary = $pointsBased ? ['points', 'wins'] : ['wins'];
        foreach (array_unique(array_merge($primary, $order)) as $rule) {
            $cmp = match ($rule) {
                'points' => $y['points'] <=> $x['points'],
                'wins' => $y['won'] <=> $x['won'],
                'head_to_head' => $this->headToHead($x['registration_id'], $y['registration_id'], $matches),
                'set_diff' => ($y['sets_for'] - $y['sets_against']) <=> ($x['sets_for'] - $x['sets_against']),
                'game_diff' => ($y['games_for'] - $y['games_against']) <=> ($x['games_for'] - $x['games_against']),
                'games_for' => $y['games_for'] <=> $x['games_for'],
                default => 0,
            };
            if ($cmp !== 0) {
                return $cmp;
            }
        }

        return strcmp($x['name'], $y['name']);
    }

    /** -1 si x le ganó a y en el partido directo, 1 si perdió, 0 si no jugaron. */
    protected function headToHead(int $x, int $y, Collection $matches): int
    {
        $m = $matches->first(fn ($m) => $m->winner && (
            ($m->team1_registration_id === $x && $m->team2_registration_id === $y) ||
            ($m->team1_registration_id === $y && $m->team2_registration_id === $x)));
        if (! $m) {
            return 0;
        }
        $winnerId = $m->winner === 1 ? $m->team1_registration_id : $m->team2_registration_id;

        return $winnerId === $x ? -1 : 1;
    }

    /** Tabla individual de americano / mexicano: suma de juegos (puntos) de cada jugador. */
    public function individual(TournamentCategory $category): array
    {
        $players = [];
        $regs = $category->activeRegistrations()->with('player1')->get();
        foreach ($regs as $r) {
            $players[$r->player1_id] = ['user_id' => $r->player1_id, 'name' => $r->player1->name, 'short' => $r->player1->shortName(),
                'played' => 0, 'won' => 0, 'points_for' => 0, 'points_against' => 0];
        }
        $matches = $category->matches()->where('stage', MatchStage::Americano->value)->get();
        foreach ($matches as $m) {
            if (! in_array($m->status, [MatchStatus::Finished, MatchStatus::Walkover, MatchStatus::Retired], true)) {
                continue;
            }
            foreach ([1, 2] as $side) {
                foreach ($m->playerIds($side) as $pid) {
                    if (! isset($players[$pid])) {
                        $u = User::find($pid);
                        $players[$pid] = ['user_id' => $pid, 'name' => $u?->name ?? '—', 'short' => $u?->shortName() ?? '—', 'played' => 0, 'won' => 0, 'points_for' => 0, 'points_against' => 0];
                    }
                    $players[$pid]['played']++;
                    $players[$pid]['won'] += $m->winner === $side ? 1 : 0;
                    $players[$pid]['points_for'] += $side === 1 ? $m->team1_games : $m->team2_games;
                    $players[$pid]['points_against'] += $side === 1 ? $m->team2_games : $m->team1_games;
                }
            }
        }
        $rows = array_values($players);
        usort($rows, fn ($a, $b) => [$b['points_for'], $b['won'], $b['points_for'] - $b['points_against']] <=> [$a['points_for'], $a['won'], $a['points_for'] - $a['points_against']]);
        foreach ($rows as $i => &$r) {
            $r['position'] = $i + 1;
            $r['diff'] = $r['points_for'] - $r['points_against'];
        }

        return $rows;
    }

    /** ¿Terminaron todos los partidos de grupo de la categoría? */
    public function groupStageFinished(TournamentCategory $category): bool
    {
        $q = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)->where('stage', MatchStage::Group->value);

        return $q->exists() && ! (clone $q)->whereNotIn('status', ['finished', 'walkover', 'retired'])->exists();
    }
}
