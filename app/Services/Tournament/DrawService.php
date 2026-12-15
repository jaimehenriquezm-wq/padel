<?php

namespace App\Services\Tournament;

use App\Enums\CategoryFormat;
use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Enums\TournamentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CourtBlock;
use App\Models\Draw;
use App\Models\TournamentCategory;
use App\Models\TournamentGroup;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\RankingService;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Sortea y genera el cuadro de una categoría según su formato:
 * grupos + llave, eliminación directa, todos contra todos, americano, mexicano o americano de parejas fijas.
 */
class DrawService
{
    public function __construct(
        protected RankingService $ranking,
        protected AmericanoScheduler $americano,
        protected BracketBuilder $bracket,
        protected StandingsService $standings,
    ) {}

    public function generate(TournamentCategory $category, ?User $actor = null, ?int $courts = null): Draw
    {
        if ($category->matches()->exists()) {
            throw new BusinessRuleException('Esta categoría ya tiene cuadro. Bórralo primero si quieres volver a sortear.');
        }
        $teams = $this->seededTeams($category);
        $min = $category->isIndividual() ? 4 : 2;
        if ($teams->count() < $min) {
            throw new BusinessRuleException("Se necesitan al menos {$min} inscritos confirmados o preinscritos para sortear.");
        }
        if (! $category->isIndividual() && $teams->contains(fn ($t) => ! $t->player2_id)) {
            throw new BusinessRuleException('Hay inscritos sin pareja. Arma las parejas antes de sortear.');
        }

        $draw = DB::transaction(function () use ($category, $teams, $actor, $courts) {
            $result = match ($category->format) {
                CategoryFormat::Knockout => $this->buildKnockout($category, $teams),
                CategoryFormat::GroupsKnockout => $this->buildGroups($category, $teams),
                CategoryFormat::RoundRobin, CategoryFormat::FixedAmericano => $this->buildRoundRobin($category, $teams),
                CategoryFormat::Americano => $this->buildAmericano($category, $teams, $courts),
                CategoryFormat::Mexicano => $this->buildMexicanoRound($category, 1, $courts),
            };

            $category->update(['status' => 'drawn']);
            if ($category->tournament->status === TournamentStatus::Registration || $category->tournament->status === TournamentStatus::Draft) {
                $category->tournament->update(['status' => TournamentStatus::InProgress]);
            }

            return Draw::create([
                'club_id' => $category->club_id,
                'tournament_category_id' => $category->id,
                'type' => $category->format->value,
                'result' => $result,
                'performed_by' => $actor?->id,
                'published_at' => now(),
            ]);
        });
        AuditLog::record('draw.generated', $category, 'Sorteo de '.$category->tournament->name.' · '.$category->name);

        return $draw;
    }

    /** Borra el cuadro si todavía no hay resultados cargados. */
    public function reset(TournamentCategory $category, ?User $actor = null): void
    {
        $played = $category->matches()->whereIn('status', ['finished', 'walkover', 'retired', 'in_play'])->exists();
        if ($played) {
            throw new BusinessRuleException('Ya hay partidos jugados; el cuadro no se puede borrar.');
        }
        DB::transaction(function () use ($category) {
            foreach ($category->matches()->whereNotNull('court_block_id')->get() as $m) {
                $m->court_block_id && CourtBlock::withoutGlobalScopes()->whereKey($m->court_block_id)->delete();
            }
            $category->matches()->delete();
            $category->groups()->delete();
            $category->registrations()->update(['seed' => null]);
            $category->update(['status' => 'registration']);
        });
        AuditLog::record('draw.reset', $category, 'Cuadro borrado: '.$category->name);
    }

    /** Equipos activos ordenados por siembra: primero la siembra manual, luego el ranking del club, luego al azar. */
    public function seededTeams(TournamentCategory $category): Collection
    {
        $teams = $category->activeRegistrations()->with(['player1', 'player2'])->get()->shuffle();
        $ids = $teams->flatMap(fn ($t) => $t->playerIds())->unique()->all();
        $points = $this->ranking->pointsFor($category->club_id, $ids, $category->level, $category->gender->value);

        return $teams->sortBy(fn (TournamentRegistration $t) => [
            $t->seed ?? 9999,
            -array_sum(array_map(fn ($id) => $points[$id] ?? 0, $t->playerIds())),
        ])->values();
    }

    // ── Eliminación directa ───────────────────────────────────────────

    protected function buildKnockout(TournamentCategory $category, Collection $teams): array
    {
        $teams->values()->each(fn ($t, $i) => $t->update(['seed' => $i + 1]));
        $pairs = $this->bracket->firstRound($teams->pluck('id')->all());
        $this->createBracket($category, $pairs, MatchStage::Knockout);
        if ($category->has_consolation) {
            $this->linkConsolation($category);
        }

        return ['seeds' => $teams->map(fn ($t) => $t->name())->all(), 'first_round' => $this->namesOf($pairs)];
    }

    /**
     * Crea todas las rondas de una llave a partir de la primera, enlazando cada partido con el siguiente.
     *
     * @param  array<int, array{0:?int, 1:?int}>  $pairs  registros por partido de primera ronda
     */
    public function createBracket(TournamentCategory $category, array $pairs, MatchStage $stage): array
    {
        $rounds = [];
        $count = count($pairs);
        $round = 1;
        // Crear todos los partidos vacíos ronda por ronda
        while ($count >= 1) {
            for ($i = 0; $i < $count; $i++) {
                $rounds[$round][$i] = TournamentMatch::create([
                    'club_id' => $category->club_id,
                    'tournament_category_id' => $category->id,
                    'stage' => $stage,
                    'round' => $round,
                    'position' => $i + 1,
                    'status' => MatchStatus::Pending,
                ]);
            }
            if ($count === 1) {
                break;
            }
            $count = intdiv($count, 2);
            $round++;
        }
        // Enlazar con la ronda siguiente
        foreach ($rounds as $r => $matches) {
            if (! isset($rounds[$r + 1])) {
                continue;
            }
            foreach ($matches as $i => $m) {
                $m->update(['next_match_id' => $rounds[$r + 1][intdiv($i, 2)]->id, 'next_slot' => $i % 2 + 1]);
            }
        }
        // Cargar la primera ronda y resolver los byes
        $results = app(MatchResultService::class);
        foreach ($pairs as $i => [$a, $b]) {
            $m = $rounds[1][$i];
            $this->assignTeam($m, 1, $a);
            $this->assignTeam($m, 2, $b);
            $m->refresh();
            if ($a && ! $b) {
                $results->bye($m, 1);
            } elseif (! $a && $b) {
                $results->bye($m, 2);
            } elseif ($a && $b) {
                $m->update(['status' => MatchStatus::Pending]);
            }
        }

        return $rounds;
    }

    /** Cuadro de consolación para los perdedores de la primera ronda (sin contar byes). */
    protected function linkConsolation(TournamentCategory $category): void
    {
        $first = $category->matches()->where('stage', MatchStage::Knockout->value)->where('round', 1)
            ->where('status', '!=', MatchStatus::Bye->value)->orderBy('position')->get();
        if ($first->count() < 2) {
            return;
        }
        // Con n perdedores la primera ronda de consolación tiene sizeFor(n)/2 partidos y n > sizeFor(n)/2,
        // así que repartiendo primero un perdedor por partido ninguno queda sin origen. Los partidos con
        // un solo perdedor pasan como bye cuando ese perdedor llega (MatchResultService::advance).
        $n = $first->count();
        $slots = intdiv(BracketBuilder::sizeFor($n), 2);
        $pairs = array_fill(0, $slots, [null, null]);
        $rounds = $this->createBracket($category, $pairs, MatchStage::Consolation);
        foreach ($first->values() as $i => $m) {
            $target = $rounds[1][$i % $slots];
            $m->update(['loser_next_match_id' => $target->id, 'loser_next_slot' => intdiv($i, $slots) + 1]);
        }
    }

    /**
     * Borra la llave final (y su consolación) de una categoría con grupos, para volver a generarla
     * después de corregir resultados de grupo. Sólo si ningún partido de la llave tiene resultado.
     */
    public function resetKnockout(TournamentCategory $category, ?User $actor = null): void
    {
        if ($category->format !== CategoryFormat::GroupsKnockout) {
            throw new BusinessRuleException('Esta categoría no tiene fase de grupos.');
        }
        $q = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)
            ->whereIn('stage', [MatchStage::Knockout->value, MatchStage::Consolation->value]);
        if (! (clone $q)->exists()) {
            throw new BusinessRuleException('Esta categoría todavía no tiene llave final.');
        }
        if ((clone $q)->whereIn('status', ['finished', 'walkover', 'retired', 'in_play'])->exists()) {
            throw new BusinessRuleException('La llave final ya tiene resultados; bórralos primero para poder rehacerla.');
        }
        DB::transaction(function () use ($q) {
            $blocks = (clone $q)->whereNotNull('court_block_id')->pluck('court_block_id');
            CourtBlock::withoutGlobalScopes()->whereIn('id', $blocks)->delete();
            (clone $q)->update(['next_match_id' => null, 'loser_next_match_id' => null]);
            (clone $q)->delete();
        });
        AuditLog::record('draw.bracket_reset', $category, 'Llave final borrada: '.$category->name);
    }

    // ── Grupos ────────────────────────────────────────────────────────

    protected function buildGroups(TournamentCategory $category, Collection $teams): array
    {
        $size = max(3, (int) $category->group_size);
        $groupCount = max(1, (int) ceil($teams->count() / $size));
        $letters = range('A', 'Z');
        $groups = [];
        for ($g = 0; $g < $groupCount; $g++) {
            $groups[$g] = TournamentGroup::create([
                'club_id' => $category->club_id,
                'tournament_category_id' => $category->id,
                'name' => 'Grupo '.$letters[$g],
                'sort' => $g,
            ]);
        }
        // Reparto en serpentina: las cabezas de serie quedan en grupos distintos.
        $members = array_fill(0, $groupCount, []);
        foreach ($teams->values() as $i => $team) {
            $row = intdiv($i, $groupCount);
            $col = $i % $groupCount;
            $g = $row % 2 === 0 ? $col : $groupCount - 1 - $col;
            $members[$g][] = $team;
            $team->update(['seed' => $i + 1]);
        }
        $out = [];
        foreach ($groups as $g => $group) {
            foreach ($members[$g] as $k => $team) {
                $group->registrations()->attach($team->id, ['sort' => $k]);
            }
            $this->createRoundRobinMatches($category, collect($members[$g]), $group);
            $out[$group->name] = collect($members[$g])->map(fn ($t) => $t->name())->all();
        }

        return ['groups' => $out];
    }

    protected function buildRoundRobin(TournamentCategory $category, Collection $teams): array
    {
        $group = TournamentGroup::create([
            'club_id' => $category->club_id, 'tournament_category_id' => $category->id, 'name' => 'Tabla general', 'sort' => 0,
        ]);
        foreach ($teams->values() as $k => $team) {
            $group->registrations()->attach($team->id, ['sort' => $k]);
        }
        $this->createRoundRobinMatches($category, $teams, $group);

        return ['teams' => $teams->map(fn ($t) => $t->name())->all()];
    }

    protected function createRoundRobinMatches(TournamentCategory $category, Collection $teams, TournamentGroup $group): void
    {
        $byId = $teams->keyBy('id');
        foreach (RoundRobin::rounds($teams->pluck('id')->all()) as $r => $matches) {
            foreach ($matches as $p => [$a, $b]) {
                $m = TournamentMatch::create([
                    'club_id' => $category->club_id,
                    'tournament_category_id' => $category->id,
                    'stage' => MatchStage::Group,
                    'tournament_group_id' => $group->id,
                    'round' => $r + 1,
                    'position' => $p + 1,
                    'status' => MatchStatus::Pending,
                ]);
                $this->assignTeam($m, 1, $a, $byId[$a] ?? null);
                $this->assignTeam($m, 2, $b, $byId[$b] ?? null);
            }
        }
    }

    /** Arma la llave final con los clasificados de cada grupo (1º y 2º por defecto), sin cruces del mismo grupo en primera ronda. */
    public function generateKnockoutFromGroups(TournamentCategory $category, ?User $actor = null): Draw
    {
        if ($category->format !== CategoryFormat::GroupsKnockout) {
            throw new BusinessRuleException('Esta categoría no tiene fase de grupos.');
        }
        if ($category->matches()->where('stage', MatchStage::Knockout->value)->exists()) {
            throw new BusinessRuleException('La llave ya fue generada.');
        }
        if (! $this->standings->groupStageFinished($category)) {
            throw new BusinessRuleException('Faltan partidos de la fase de grupos.');
        }

        $q = max(1, (int) $category->qualifiers_per_group);
        $byPosition = [];
        $groupOf = [];
        foreach ($category->groups()->get() as $group) {
            foreach (array_slice($this->standings->forGroup($group), 0, $q) as $row) {
                $byPosition[$row['position']][] = $row['registration_id'];
                $groupOf[$row['registration_id']] = $group->name;
            }
        }
        ksort($byPosition);
        $seeded = array_merge(...array_values($byPosition)); // 1º de cada grupo, luego 2º, …

        $draw = DB::transaction(function () use ($category, $seeded, $groupOf, $actor) {
            $pairs = $this->bracket->firstRound($seeded, $groupOf);
            $this->createBracket($category, $pairs, MatchStage::Knockout);
            if ($category->has_consolation) {
                $this->linkConsolation($category);
            }

            return Draw::create([
                'club_id' => $category->club_id,
                'tournament_category_id' => $category->id,
                'type' => 'bracket',
                'result' => ['first_round' => $this->namesOf($pairs)],
                'performed_by' => $actor?->id,
                'published_at' => now(),
            ]);
        });
        AuditLog::record('draw.bracket', $category, 'Llave final generada: '.$category->name);

        return $draw;
    }

    // ── Americano y mexicano ──────────────────────────────────────────

    protected function buildAmericano(TournamentCategory $category, Collection $teams, ?int $courts): array
    {
        $players = $teams->pluck('player1_id')->all();
        $rounds = $category->rounds ?: min(count($players) - 1, 7);
        $schedule = $this->americano->generate($players, $rounds, $courts);
        $names = User::whereIn('id', $players)->get()->keyBy('id');

        $out = [];
        foreach ($schedule as $r => $round) {
            foreach ($round['matches'] as $p => [$t1, $t2]) {
                TournamentMatch::create([
                    'club_id' => $category->club_id,
                    'tournament_category_id' => $category->id,
                    'stage' => MatchStage::Americano,
                    'round' => $r + 1,
                    'position' => $p + 1,
                    'team1_player1_id' => $t1[0], 'team1_player2_id' => $t1[1],
                    'team2_player1_id' => $t2[0], 'team2_player2_id' => $t2[1],
                    'status' => MatchStatus::Pending,
                ]);
            }
            $out[] = [
                'round' => $r + 1,
                'matches' => array_map(fn ($m) => [
                    $names[$m[0][0]]->shortName().' / '.$names[$m[0][1]]->shortName(),
                    $names[$m[1][0]]->shortName().' / '.$names[$m[1][1]]->shortName(),
                ], $round['matches']),
                'resting' => array_map(fn ($id) => $names[$id]->shortName(), $round['resting']),
            ];
        }

        return ['rounds' => $out];
    }

    /**
     * Mexicano: la ronda 1 se arma por ranking; desde la 2, según la tabla del momento (1º+4º vs 2º+3º en cada cancha).
     */
    public function buildMexicanoRound(TournamentCategory $category, int $round, ?int $courts = null): array
    {
        if ($round > 1) {
            $pending = $category->matches()->where('stage', MatchStage::Americano->value)->where('round', $round - 1)
                ->whereNotIn('status', ['finished', 'walkover', 'retired'])->exists();
            if ($pending) {
                throw new BusinessRuleException('Termina la ronda anterior antes de generar la siguiente.');
            }
            // Sólo quienes siguen inscritos: un jugador retirado no entra en las rondas siguientes.
            $active = $category->activeRegistrations()->pluck('player1_id')->all();
            $order = array_values(array_intersect(array_column($this->standings->individual($category), 'user_id'), $active));
        } else {
            $order = $this->seededTeams($category)->pluck('player1_id')->all();
        }
        $slots = intdiv(count($order), 4);
        if ($courts) {
            $slots = min($slots, $courts);
        }
        $playing = array_slice($order, 0, $slots * 4);
        $resting = array_slice($order, $slots * 4);

        $out = [];
        foreach (array_chunk($playing, 4) as $p => [$a, $b, $c, $d]) {
            TournamentMatch::create([
                'club_id' => $category->club_id,
                'tournament_category_id' => $category->id,
                'stage' => MatchStage::Americano,
                'round' => $round,
                'position' => $p + 1,
                'team1_player1_id' => $a, 'team1_player2_id' => $d,
                'team2_player1_id' => $b, 'team2_player2_id' => $c,
                'status' => MatchStatus::Pending,
            ]);
            $out[] = [$a, $d, $b, $c];
        }

        return ['round' => $round, 'matches' => $out, 'resting' => $resting];
    }

    public function nextMexicanoRound(TournamentCategory $category, ?User $actor = null, ?int $courts = null): Draw
    {
        $round = (int) $category->matches()->where('stage', MatchStage::Americano->value)->max('round') + 1;
        if ($category->rounds && $round > $category->rounds) {
            throw new BusinessRuleException("El mexicano ya completó sus {$category->rounds} rondas.");
        }
        $result = DB::transaction(fn () => $this->buildMexicanoRound($category, $round, $courts));

        return Draw::create([
            'club_id' => $category->club_id, 'tournament_category_id' => $category->id, 'type' => 'mexicano_round',
            'result' => $result, 'performed_by' => $actor?->id, 'published_at' => now(),
        ]);
    }

    // ── Utilidades ────────────────────────────────────────────────────

    public function assignTeam(TournamentMatch $m, int $side, ?int $registrationId, ?TournamentRegistration $reg = null): void
    {
        $reg ??= $registrationId ? TournamentRegistration::withoutGlobalScopes()->find($registrationId) : null;
        $m->update([
            "team{$side}_registration_id" => $reg?->id,
            "team{$side}_player1_id" => $reg?->player1_id,
            "team{$side}_player2_id" => $reg?->player2_id,
        ]);
    }

    protected function namesOf(array $pairs): array
    {
        $ids = collect($pairs)->flatten()->filter()->unique()->all();
        $regs = TournamentRegistration::withoutGlobalScopes()->with(['player1', 'player2'])->whereIn('id', $ids)->get()->keyBy('id');

        return array_map(fn ($p) => [
            $p[0] ? $regs[$p[0]]->name() : 'Libre',
            $p[1] ? $regs[$p[1]]->name() : 'Libre',
        ], $pairs);
    }
}
