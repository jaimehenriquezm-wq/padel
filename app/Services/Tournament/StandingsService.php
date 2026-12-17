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
                'played' => 0, 'won' => 0, 'drawn' => 0, 'lost' => 0,
                'sets_for' => 0, 'sets_against' => 0,
                'games_for' => 0, 'games_against' => 0,
                'points' => 0,
            ];
        }

        $pointsBased = $category->isPointsBased();
        $played = [];
        foreach ($matches as $m) {
            if (! $this->counts($m)) {
                continue;
            }
            $a = $m->team1_registration_id;
            $b = $m->team2_registration_id;
            if (! isset($rows[$a], $rows[$b])) {
                continue;
            }
            $played[] = $m;
            foreach ([[$a, 1], [$b, 2]] as [$id, $side]) {
                $rows[$id]['played']++;
                $won = $m->winner === $side;
                $rows[$id][$won ? 'won' : (! $m->winner ? 'drawn' : 'lost')]++;
                $rows[$id]['sets_for'] += $side === 1 ? $m->team1_sets : $m->team2_sets;
                $rows[$id]['sets_against'] += $side === 1 ? $m->team2_sets : $m->team1_sets;
                $rows[$id]['games_for'] += $side === 1 ? $m->team1_games : $m->team2_games;
                $rows[$id]['games_against'] += $side === 1 ? $m->team2_games : $m->team1_games;
                $rows[$id]['points'] += $pointsBased ? ($side === 1 ? $m->team1_games : $m->team2_games) : ($won ? 1 : 0);
            }
        }

        $rows = $this->rank(array_values($rows), $category->tiebreakerOrder(), collect($played), fn ($r) => $r['registration_id']);

        foreach ($rows as $i => &$r) {
            $r['position'] = $i + 1;
            $r['set_diff'] = $r['sets_for'] - $r['sets_against'];
            $r['game_diff'] = $r['games_for'] - $r['games_against'];
        }

        return $rows;
    }

    /** Un partido suma en la tabla si terminó (con o sin ganador), por W.O. o por retiro. */
    protected function counts(TournamentMatch $m): bool
    {
        return in_array($m->status, [MatchStatus::Finished, MatchStatus::Walkover, MatchStatus::Retired], true);
    }

    /** Valor de una fila para un criterio (mayor es mejor). */
    protected function value(array $row, string $rule): ?int
    {
        $individual = isset($row['user_id']);

        return match ($rule) {
            'wins' => $row['won'],
            'points' => $individual ? $row['points_for'] : $row['points'],
            'set_diff' => $individual ? null : $row['sets_for'] - $row['sets_against'],
            'game_diff' => $individual ? $row['points_for'] - $row['points_against'] : $row['games_for'] - $row['games_against'],
            'games_for' => $individual ? $row['points_for'] : $row['games_for'],
            default => null,
        };
    }

    /**
     * Ordena aplicando los criterios en orden: separa por el primero y desempata cada grupo de empatados
     * con los siguientes. El enfrentamiento directo se resuelve como mini tabla de partidos ganados entre
     * los empatados (con dos equipos es el partido entre ellos). Si todo sigue igual, por nombre.
     *
     * @param  callable(array): int  $idOf  identificador del equipo en los partidos
     */
    protected function rank(array $rows, array $rules, Collection $matches, callable $idOf): array
    {
        if (count($rows) <= 1) {
            return $rows;
        }
        if (! $rules) {
            usort($rows, fn ($x, $y) => strcmp($x['name'], $y['name']));

            return $rows;
        }
        $rule = array_shift($rules);
        if ($rule === 'head_to_head') {
            if (isset($rows[0]['user_id'])) {
                return $this->rank($rows, $rules, $matches, $idOf); // no aplica a la tabla individual
            }
            $ids = array_map($idOf, $rows);
            $wins = array_fill_keys($ids, 0);
            foreach ($matches as $m) {
                if ($m->winner && in_array($m->team1_registration_id, $ids, true) && in_array($m->team2_registration_id, $ids, true)) {
                    $wins[$m->winner === 1 ? $m->team1_registration_id : $m->team2_registration_id]++;
                }
            }
            $key = fn ($r) => $wins[$idOf($r)];
        } else {
            $key = fn ($r) => $this->value($r, $rule);
        }
        if ($key($rows[0]) === null) {
            return $this->rank($rows, $rules, $matches, $idOf);
        }

        $buckets = [];
        foreach ($rows as $r) {
            $buckets[$key($r)][] = $r;
        }
        krsort($buckets);
        $out = [];
        foreach ($buckets as $bucket) {
            array_push($out, ...$this->rank($bucket, $rules, $matches, $idOf));
        }

        return $out;
    }

    /** Tabla individual de americano / mexicano, ordenada con los desempates de la categoría (sin enfrentamiento directo). */
    public function individual(TournamentCategory $category): array
    {
        $players = [];
        $blank = fn ($id, $name, $short) => ['user_id' => $id, 'name' => $name, 'short' => $short,
            'played' => 0, 'won' => 0, 'drawn' => 0, 'lost' => 0, 'points_for' => 0, 'points_against' => 0];
        $regs = $category->activeRegistrations()->with('player1')->get();
        foreach ($regs as $r) {
            $players[$r->player1_id] = $blank($r->player1_id, $r->player1->name, $r->player1->shortName());
        }
        $matches = $category->matches()->where('stage', MatchStage::Americano->value)->get();
        foreach ($matches as $m) {
            if (! $this->counts($m)) {
                continue;
            }
            foreach ([1, 2] as $side) {
                foreach ($m->playerIds($side) as $pid) {
                    if (! isset($players[$pid])) {
                        $u = User::find($pid);
                        $players[$pid] = $blank($pid, $u?->name ?? '—', $u?->shortName() ?? '—');
                    }
                    $players[$pid]['played']++;
                    $players[$pid][$m->winner === $side ? 'won' : (! $m->winner ? 'drawn' : 'lost')]++;
                    $players[$pid]['points_for'] += $side === 1 ? $m->team1_games : $m->team2_games;
                    $players[$pid]['points_against'] += $side === 1 ? $m->team2_games : $m->team1_games;
                }
            }
        }
        $rows = $this->rank(array_values($players), $category->tiebreakerOrder(), collect(), fn ($r) => $r['user_id']);
        foreach ($rows as $i => &$r) {
            $r['position'] = $i + 1;
            $r['diff'] = $r['points_for'] - $r['points_against'];
        }

        return $rows;
    }

    /**
     * Clasificados de la fase de grupos en orden de siembra para la llave: todos los 1º, luego los 2º, …
     * Dentro de cada posición, por rendimiento en su grupo (promedio por partido de ganados, diferencia de sets,
     * diferencia de games y games a favor; así un grupo de 4 no saca ventaja sobre uno de 3). El mejor 1º es la
     * cabeza de serie 1 y, si hay byes, pasa directo.
     *
     * @return array{seeded: array<int>, groupOf: array<int, string>}
     */
    public function qualifiers(TournamentCategory $category): array
    {
        $q = max(1, (int) $category->qualifiers_per_group);
        $byPosition = [];
        $groupOf = [];
        foreach ($category->groups()->get() as $gi => $group) {
            foreach (array_slice($this->forGroup($group), 0, $q) as $row) {
                $byPosition[$row['position']][] = $row + ['group_sort' => $gi];
                $groupOf[$row['registration_id']] = $group->name;
            }
        }
        ksort($byPosition);
        $avg = fn (array $r, int $v) => $r['played'] ? $v / $r['played'] : 0.0;
        $seeded = [];
        foreach ($byPosition as $rows) {
            usort($rows, fn ($x, $y) => [
                $avg($y, $y['won']), $avg($y, $y['set_diff']), $avg($y, $y['game_diff']), $avg($y, $y['games_for']), $x['group_sort'],
            ] <=> [
                $avg($x, $x['won']), $avg($x, $x['set_diff']), $avg($x, $x['game_diff']), $avg($x, $x['games_for']), $y['group_sort'],
            ]);
            array_push($seeded, ...array_column($rows, 'registration_id'));
        }

        return ['seeded' => $seeded, 'groupOf' => $groupOf];
    }

    /** ¿Terminaron todos los partidos de grupo de la categoría? */
    public function groupStageFinished(TournamentCategory $category): bool
    {
        $q = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)->where('stage', MatchStage::Group->value);

        return $q->exists() && ! (clone $q)->whereNotIn('status', ['finished', 'walkover', 'retired'])->exists();
    }
}
