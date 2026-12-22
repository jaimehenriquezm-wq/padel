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
use App\Models\Tournament;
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

    /**
     * @param  int|null  $courts  canchas disponibles (americanos)
     * @param  array<int>  $courtIds  canchas reales en orden: «Cancha 1» es la primera (americanos)
     */
    /**
     * Sortea de una vez todas las categorías que aún no tienen cuadro. Las que no se pueden (pocos inscritos,
     * gente sin pareja) se saltan con su motivo; las demás quedan sorteadas igual.
     *
     * @return array{done: list<TournamentCategory>, skipped: array<string, string>}
     */
    public function generateAll(Tournament $tournament, ?User $actor = null): array
    {
        $done = [];
        $skipped = [];
        $categories = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->orderBy('sort')->orderBy('id')->get();
        foreach ($categories as $category) {
            if ($category->matches()->exists()) {
                continue;
            }
            try {
                $this->generate($category, $actor);
                $done[] = $category;
            } catch (BusinessRuleException $e) {
                $skipped[$category->name] = $e->getMessage();
            }
        }
        if (! $done && ! $skipped) {
            throw new BusinessRuleException('Todas las categorías ya tienen su cuadro.');
        }

        return ['done' => $done, 'skipped' => $skipped];
    }

    public function generate(TournamentCategory $category, ?User $actor = null, ?int $courts = null, array $courtIds = []): Draw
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

        $draw = DB::transaction(function () use ($category, $teams, $actor, $courts, $courtIds) {
            if ($category->isPointsBased()) {
                $courtIds = array_values(array_unique(array_map('intval', $courtIds)));
                $category->update(['match_format' => array_merge($category->match_format ?? [], ['court_ids' => $courtIds])]);
                $courts = $courtIds ? count($courtIds) : $courts;
            }
            $result = match ($category->format) {
                CategoryFormat::Knockout => $this->buildKnockout($category, $teams),
                CategoryFormat::GroupsKnockout => $this->buildGroups($category, $teams),
                CategoryFormat::RoundRobin, CategoryFormat::FixedAmericano => $this->buildRoundRobin($category, $teams, $courts),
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

    /**
     * Intercambia dos parejas de grupos distintos (p. ej. para resolver un choque de restricciones).
     * Sus partidos de grupo pasan a la otra pareja y conservan su horario. No se puede si alguno ya se jugó
     * o si la llave ya fue generada.
     */
    public function swapPairs(TournamentCategory $category, int $a, int $b, ?User $actor = null): void
    {
        $groups = TournamentGroup::withoutGlobalScopes()->where('tournament_category_id', $category->id)->with('registrations')->get();
        $groupOf = fn (int $id) => $groups->first(fn ($g) => $g->registrations->contains('id', $id));
        $ga = $groupOf($a);
        $gb = $groupOf($b);
        if (! $ga || ! $gb) {
            throw new BusinessRuleException('Elige dos parejas de los grupos de esta categoría.');
        }
        if ($ga->id === $gb->id) {
            throw new BusinessRuleException('Las dos parejas están en el mismo grupo: elige una de otro grupo.');
        }
        if ($category->matches()->where('stage', MatchStage::Knockout->value)->exists()) {
            throw new BusinessRuleException('La llave ya fue generada: ya no se pueden cambiar parejas de grupo.');
        }
        $matches = $category->matches()->where('stage', MatchStage::Group->value)
            ->where(fn ($q) => $q->whereIn('team1_registration_id', [$a, $b])->orWhereIn('team2_registration_id', [$a, $b]))->get();
        if ($matches->contains(fn (TournamentMatch $m) => $m->isDone() || $m->status === MatchStatus::InPlay)) {
            throw new BusinessRuleException('Una de esas parejas ya jugó en su grupo: no se puede cambiar de grupo.');
        }
        $regA = TournamentRegistration::withoutGlobalScopes()->findOrFail($a);
        $regB = TournamentRegistration::withoutGlobalScopes()->findOrFail($b);

        DB::transaction(function () use ($ga, $gb, $regA, $regB, $matches) {
            $sortA = $ga->registrations->firstWhere('id', $regA->id)->pivot->sort;
            $sortB = $gb->registrations->firstWhere('id', $regB->id)->pivot->sort;
            $ga->registrations()->detach($regA->id);
            $gb->registrations()->detach($regB->id);
            $ga->registrations()->attach($regB->id, ['sort' => $sortA]);
            $gb->registrations()->attach($regA->id, ['sort' => $sortB]);
            foreach ($matches as $m) {
                foreach ([1, 2] as $side) {
                    $id = $m->{"team{$side}_registration_id"};
                    if ($id === $regA->id || $id === $regB->id) {
                        $this->assignTeam($m, $side, $id === $regA->id ? $regB->id : $regA->id, $id === $regA->id ? $regB : $regA);
                    }
                }
                $m->save();
            }
        });
        AuditLog::record('draw.swap', $category, "Cambio de grupo en {$category->name}: {$regA->name()} ({$ga->name}) ↔ {$regB->name()} ({$gb->name})");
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

    /**
     * Tamaños de grupo: con n equipos y tamaño base s se arman max(1, ⌊n/s⌋) grupos y los que sobran se reparten
     * de a uno, empezando por el grupo A (s = 3: 7 → 4+3, 8 → 4+4, 10 → 4+3+3, 11 → 4+4+3; 5 → un grupo de 5).
     *
     * @return array<int, int>
     */
    public static function groupSizes(int $teams, int $size): array
    {
        $size = max(2, $size);
        $count = max(1, intdiv($teams, $size));
        $base = intdiv($teams, $count);
        $extra = $teams % $count;

        return array_map(fn ($g) => $base + ($g < $extra ? 1 : 0), range(0, $count - 1));
    }

    protected function buildGroups(TournamentCategory $category, Collection $teams): array
    {
        $sizes = self::groupSizes($teams->count(), max(3, (int) $category->group_size));
        $groupCount = count($sizes);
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
        // Reparto en serpentina (A B C, C B A, …): las cabezas de serie quedan en grupos distintos.
        // Un grupo lleno se salta, así los grupos con un equipo más son los primeros.
        $members = array_fill(0, $groupCount, []);
        $row = 0;
        $team = $teams->values();
        $i = 0;
        while ($i < $team->count()) {
            $cols = range(0, $groupCount - 1);
            foreach ($row % 2 === 0 ? $cols : array_reverse($cols) as $g) {
                if ($i >= $team->count()) {
                    break;
                }
                if (count($members[$g]) >= $sizes[$g]) {
                    continue;
                }
                $members[$g][] = $team[$i];
                $team[$i]->update(['seed' => $i + 1]);
                $i++;
            }
            $row++;
        }
        $out = [];
        foreach ($groups as $g => $group) {
            foreach ($members[$g] as $k => $t) {
                $group->registrations()->attach($t->id, ['sort' => $k]);
            }
            $this->createRoundRobinMatches($category, collect($members[$g]), $group);
            $out[$group->name] = collect($members[$g])->map(fn ($t) => $t->name())->all();
        }

        return ['groups' => $out];
    }

    protected function buildRoundRobin(TournamentCategory $category, Collection $teams, ?int $courts = null): array
    {
        $group = TournamentGroup::create([
            'club_id' => $category->club_id, 'tournament_category_id' => $category->id, 'name' => 'Tabla general', 'sort' => 0,
        ]);
        foreach ($teams->values() as $k => $team) {
            $group->registrations()->attach($team->id, ['sort' => $k]);
        }
        $this->createRoundRobinMatches($category, $teams, $group, $category->format === CategoryFormat::FixedAmericano ? ($courts ?? 0) : null);

        return ['teams' => $teams->map(fn ($t) => $t->name())->all()];
    }

    /**
     * Partidos de todos contra todos. En el americano por parejas fijas ($courts no nulo) cada partido lleva su
     * «Cancha N», que rota ronda a ronda; el orden de los partidos se elige para que las parejas no repitan cancha.
     */
    protected function createRoundRobinMatches(TournamentCategory $category, Collection $teams, TournamentGroup $group, ?int $courts = null): void
    {
        $byId = $teams->keyBy('id');
        $rounds = RoundRobin::rounds($teams->pluck('id')->all());
        $k = $courts === null ? 0 : max(1, min($courts ?: PHP_INT_MAX, max(array_map('count', $rounds ?: [[]]))));
        $lastCourt = $history = [];
        foreach ($rounds as $r => $matches) {
            if ($k) {
                [$order] = AmericanoScheduler::orderForCourts($matches, $lastCourt, $r + 1, $k, $history);
                $matches = array_map(fn ($i) => $matches[$i], $order);
                $lastCourt = [];
            }
            foreach ($matches as $p => [$a, $b]) {
                $number = $k ? AmericanoScheduler::courtFor($r + 1, $p + 1, $k) : null;
                if ($k) {
                    foreach ([$a, $b] as $team) {
                        $lastCourt[$team] = $number;
                        $history[$team][$number] = ($history[$team][$number] ?? 0) + 1;
                    }
                }
                $m = TournamentMatch::create([
                    'club_id' => $category->club_id,
                    'tournament_category_id' => $category->id,
                    'stage' => MatchStage::Group,
                    'tournament_group_id' => $group->id,
                    'round' => $r + 1,
                    'position' => $p + 1,
                    'court_number' => $number,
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

        // 1º de cada grupo, luego 2º, …; dentro de cada posición, por rendimiento: el mejor 1º pasa directo si hay byes.
        ['seeded' => $seeded, 'groupOf' => $groupOf] = $this->standings->qualifiers($category);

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

    /**
     * Cómo queda la llave final de una categoría con grupos: cuántos clasificados, cuántos pasan directo
     * y cuántos juegan la previa. Antes del sorteo se estima con los inscritos activos.
     *
     * @return array{qualifiers:int, size:int, byes:int, playing:int, first_round:string, bye_round:?string, text:string}|null
     */
    public function knockoutPreview(TournamentCategory $category): ?array
    {
        if ($category->format !== CategoryFormat::GroupsKnockout) {
            return null;
        }
        $q = max(1, (int) $category->qualifiers_per_group);
        $groups = $category->groups()->withCount('registrations')->get();
        $sizes = $groups->isNotEmpty()
            ? $groups->pluck('registrations_count')->all()
            : ($category->activeRegistrations()->count() >= 2
                ? self::groupSizes($category->activeRegistrations()->count(), max(3, (int) $category->group_size))
                : []);
        $n = array_sum(array_map(fn ($s) => min($q, $s), $sizes));
        if ($n < 2) {
            return null;
        }
        $size = BracketBuilder::sizeFor($n);
        $byes = $size - $n;
        $rounds = (int) log($size, 2);
        $first = self::roundName($rounds - 1);
        $second = $rounds >= 2 ? self::roundName($rounds - 2) : null;
        $groupsText = count($sizes) === 1 ? '1 grupo' : count($sizes).' grupos';
        $text = $byes === 0
            ? "Con {$n} clasificados ({$groupsText}) la llave queda completa: todos parten en ".mb_strtolower($first).'.'
            : "Con {$n} clasificados: {$byes} ".($byes === 1 ? 'pasa' : 'pasan').' directo a '.mb_strtolower($second)
                .' y '.($n - $byes).' parejas juegan la previa.';

        return ['qualifiers' => $n, 'size' => $size, 'byes' => $byes, 'playing' => $n - $byes, 'first_round' => $first, 'bye_round' => $byes ? $second : null, 'text' => $text];
    }

    /** Nombre de una ronda de llave según cuántas faltan para la final (0 = final). */
    public static function roundName(int $fromEnd): string
    {
        return match ($fromEnd) {
            0 => 'Final',
            1 => 'Semifinal',
            2 => 'Cuartos de final',
            3 => 'Octavos de final',
            4 => 'Dieciseisavos de final',
            default => 'Ronda de '.(2 ** ($fromEnd + 1)),
        };
    }

    // ── Americano y mexicano ──────────────────────────────────────────

    protected function buildAmericano(TournamentCategory $category, Collection $teams, ?int $courts): array
    {
        $players = $teams->pluck('player1_id')->all();
        $rounds = $category->rounds ?: min(count($players) - 1, 7);
        $schedule = $this->americano->generate($players, $rounds, $courts);
        $k = max(1, count($schedule[0]['matches'] ?? []));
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
                    'court_number' => AmericanoScheduler::courtFor($r + 1, $p + 1, $k),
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
                'court_number' => $p + 1, // mexicano: la cancha 1 es la de los mejores de la tabla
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
        $courts ??= count(($category->match_format ?? [])['court_ids'] ?? []) ?: null;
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
