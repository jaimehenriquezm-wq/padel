<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Services\Tournament\AmericanoScheduler;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\StandingsService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Formatos de torneo: grupos de 3, llave desde grupos con byes, desempates, americano por tiempo y rotación de canchas. */
class TournamentFormatsTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected Tournament $tournament;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
        $this->tournament = Tournament::create([
            'club_id' => $this->club->id, 'name' => 'Torneo de Verano', 'starts_on' => '2026-12-20', 'ends_on' => '2026-12-21',
            'status' => 'registration',
        ]);
    }

    protected function category(CategoryFormat $format, array $over = []): TournamentCategory
    {
        return TournamentCategory::create(array_merge([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => 'Open',
            'format' => $format, 'capacity' => 64, 'price' => 0,
        ], $over));
    }

    /** @return array<TournamentRegistration> */
    protected function pairs(TournamentCategory $cat, int $n): array
    {
        $svc = app(RegistrationService::class);
        $out = [];
        for ($i = 0; $i < $n; $i++) {
            $out[] = $svc->register($cat, $this->player("A$i"), $this->player("B$i"));
        }

        return $out;
    }

    protected function singles(TournamentCategory $cat, int $n): array
    {
        $svc = app(RegistrationService::class);

        return array_map(fn ($i) => $svc->register($cat, $this->player("P$i")), range(1, $n));
    }

    protected function record(TournamentMatch $m, array $sets): void
    {
        app(MatchResultService::class)->record($m->fresh(), $sets);
    }

    // ── Grupos ────────────────────────────────────────────────────────

    public function test_group_sizes_with_base_3_and_4(): void
    {
        $three = [4 => [4], 5 => [5], 6 => [3, 3], 7 => [4, 3], 8 => [4, 4], 9 => [3, 3, 3], 10 => [4, 3, 3], 11 => [4, 4, 3], 12 => [3, 3, 3, 3]];
        foreach ($three as $n => $sizes) {
            $this->assertSame($sizes, DrawService::groupSizes($n, 3), "n = $n, tamaño 3");
        }
        $four = [4 => [4], 5 => [5], 6 => [6], 7 => [7], 8 => [4, 4], 9 => [5, 4], 10 => [5, 5], 11 => [6, 5], 12 => [4, 4, 4]];
        foreach ($four as $n => $sizes) {
            $this->assertSame($sizes, DrawService::groupSizes($n, 4), "n = $n, tamaño 4");
        }
    }

    public function test_new_categories_default_to_groups_of_3_and_draw_keeps_serpentine(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout);
        $this->assertSame(3, $cat->fresh()->group_size);
        $this->pairs($cat, 7);
        app(DrawService::class)->generate($cat);

        $groups = $cat->groups()->withCount('registrations')->get();
        $this->assertSame([4, 3], $groups->pluck('registrations_count')->all());
        // Las dos primeras cabezas de serie quedan en grupos distintos; la 3 va al grupo B y la 4 al A (serpentina).
        $groupOfSeed = fn (int $seed) => $groups->first(fn ($g) => $g->registrations()->where('seed', $seed)->exists())->name;
        $this->assertSame('Grupo A', $groupOfSeed(1));
        $this->assertSame('Grupo B', $groupOfSeed(2));
        $this->assertSame('Grupo B', $groupOfSeed(3));
        $this->assertSame('Grupo A', $groupOfSeed(4));
        $this->assertSame(6 + 3, $cat->matches()->where('stage', 'group')->count());

        foreach ([4 => [4], 5 => [5], 9 => [3, 3, 3], 10 => [4, 3, 3], 11 => [4, 4, 3]] as $n => $sizes) {
            $c = $this->category(CategoryFormat::GroupsKnockout, ['name' => "Cat $n"]);
            $this->pairs($c, $n);
            app(DrawService::class)->generate($c);
            $this->assertSame($sizes, $c->groups()->withCount('registrations')->get()->pluck('registrations_count')->all(), "n = $n");
        }
    }

    // ── Llave desde grupos ────────────────────────────────────────────

    /**
     * Juega la fase de grupos: gana siempre la pareja con mejor siembra. En el grupo $dominant el ganador
     * gana 6-0 6-0 (es «el mejor 1º»); en los demás, 6-4 6-4.
     */
    protected function playGroups(TournamentCategory $cat, string $dominant): void
    {
        foreach ($cat->matches()->where('stage', 'group')->with(['group', 'team1', 'team2'])->get() as $m) {
            $side = $m->team1->seed < $m->team2->seed ? 1 : 2;
            $big = $m->group->name === $dominant;
            $score = $big ? [6, 0] : [6, 4];
            $this->record($m, $side === 1 ? [$score, $score] : [array_reverse($score), array_reverse($score)]);
        }
    }

    public function test_best_group_winner_gets_the_bye_with_3_groups(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout, ['qualifiers_per_group' => 1]);
        $this->pairs($cat, 9);
        $draws = app(DrawService::class);
        $draws->generate($cat);
        $this->assertSame(3, $cat->groups()->count());

        $preview = $draws->knockoutPreview($cat);
        $this->assertSame(['qualifiers' => 3, 'byes' => 1, 'playing' => 2], array_intersect_key($preview, array_flip(['qualifiers', 'byes', 'playing'])));
        $this->assertSame('Con 3 clasificados: 1 pasa directo a final y 2 parejas juegan la previa.', $preview['text']);

        $this->playGroups($cat, 'Grupo C');
        $winnerC = app(StandingsService::class)->forGroup($cat->groups()->where('name', 'Grupo C')->first())[0]['registration_id'];
        $draws->generateKnockoutFromGroups($cat);

        $first = $cat->matches()->where('stage', 'knockout')->where('round', 1)->orderBy('position')->get();
        $bye = $first->firstWhere('status', MatchStatus::Bye);
        $this->assertNotNull($bye);
        $this->assertSame($winnerC, $bye->winner === 1 ? $bye->team1_registration_id : $bye->team2_registration_id);
        $this->assertSame('Pasa directo', $bye->status->getLabel());
        // El que pasa directo ya está en la final.
        $final = $cat->matches()->where('stage', 'knockout')->where('round', 2)->first();
        $this->assertContains($winnerC, [$final->team1_registration_id, $final->team2_registration_id]);
    }

    public function test_byes_go_to_group_winners_by_performance_with_5_groups(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout, ['qualifiers_per_group' => 2]);
        $this->pairs($cat, 15);
        $draws = app(DrawService::class);
        $draws->generate($cat);
        $this->assertSame(5, $cat->groups()->count());
        $this->assertSame('Con 10 clasificados: 6 pasan directo a cuartos de final y 4 parejas juegan la previa.', $draws->knockoutPreview($cat)['text']);

        $this->playGroups($cat, 'Grupo D');
        $standings = app(StandingsService::class);
        $q = $standings->qualifiers($cat);
        $firsts = $cat->groups()->get()->map(fn ($g) => $standings->forGroup($g)[0]['registration_id'])->all();
        // Los 5 primeros van antes que los segundos, y el 1º del grupo D (el que más dominó) es la cabeza de serie 1.
        $this->assertEqualsCanonicalizing($firsts, array_slice($q['seeded'], 0, 5));
        $winnerD = $standings->forGroup($cat->groups()->where('name', 'Grupo D')->first())[0]['registration_id'];
        $this->assertSame($winnerD, $q['seeded'][0]);

        $draws->generateKnockoutFromGroups($cat);
        $byes = $cat->matches()->where('stage', 'knockout')->where('round', 1)->where('status', MatchStatus::Bye->value)->get();
        $this->assertCount(6, $byes);
        $passing = $byes->map(fn ($m) => $m->winner === 1 ? $m->team1_registration_id : $m->team2_registration_id)->all();
        $this->assertEqualsCanonicalizing(array_slice($q['seeded'], 0, 6), $passing);
        $this->assertSame(2, $cat->matches()->where('stage', 'knockout')->where('round', 1)->where('status', '!=', MatchStatus::Bye->value)->count());
    }

    // ── Desempates ────────────────────────────────────────────────────

    public function test_tiebreakers_are_configurable_with_head_to_head(): void
    {
        $cat = $this->category(CategoryFormat::RoundRobin);
        [$a, $b, $c, $d] = $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        $find = fn ($x, $y) => $cat->matches()->where(fn ($q) => $q->where(fn ($w) => $w->where('team1_registration_id', $x->id)->where('team2_registration_id', $y->id))
            ->orWhere(fn ($w) => $w->where('team1_registration_id', $y->id)->where('team2_registration_id', $x->id)))->first();
        $win = function ($winner, $loser, array $set) use ($find) {
            $m = $find($winner, $loser);
            $this->record($m, $m->team1_registration_id === $winner->id ? [$set, $set] : [array_reverse($set), array_reverse($set)]);
        };
        // A y B ganan 2 cada uno; A le ganó a B, pero B tiene mejor diferencia de games.
        $win($a, $b, [6, 4]);
        $win($b, $c, [6, 0]);
        $win($b, $d, [6, 0]);
        $win($c, $a, [6, 4]);
        $win($a, $d, [6, 4]);
        $win($d, $c, [6, 4]);

        $standings = app(StandingsService::class);
        $this->assertSame(['wins', 'head_to_head', 'set_diff', 'game_diff', 'games_for'], $cat->tiebreakerOrder());
        $this->assertSame($a->id, $standings->forCategory($cat)[0]['registration_id']);

        $cat->update(['tiebreakers' => ['wins', 'game_diff', 'head_to_head']]);
        $this->assertSame($b->id, $standings->forCategory($cat->fresh())[0]['registration_id']);

        // Enfrentamiento directo entre tres empatados: mini tabla de ganados entre ellos.
        $cat->update(['tiebreakers' => ['head_to_head', 'game_diff']]);
        $rows = $standings->forCategory($cat->fresh());
        $this->assertSame(4, count($rows));
        $this->assertSame([1, 2, 3, 4], array_column($rows, 'position'));
    }

    public function test_americano_default_tiebreakers_and_configurable_individual_table(): void
    {
        $this->assertSame(['wins', 'game_diff', 'head_to_head', 'games_for'], $this->category(CategoryFormat::FixedAmericano)->tiebreakerOrder());
        $cat = $this->category(CategoryFormat::Americano, ['name' => 'Americano']);
        $this->assertSame(TournamentCategory::AMERICANO_TIEBREAKERS, $cat->tiebreakerOrder());
        [$p1, $p2, $p3, $p4, $p5] = array_map(fn ($r) => $r->player1_id, $this->singles($cat, 5));
        $make = fn (int $round, array $t1, array $t2) => TournamentMatch::create([
            'club_id' => $this->club->id, 'tournament_category_id' => $cat->id, 'stage' => MatchStage::Americano, 'round' => $round, 'position' => 1,
            'team1_player1_id' => $t1[0], 'team1_player2_id' => $t1[1], 'team2_player1_id' => $t2[0], 'team2_player2_id' => $t2[1],
        ]);
        $this->record($make(1, [$p1, $p2], [$p3, $p4]), [[11, 10]]);
        $this->record($make(2, [$p1, $p3], [$p2, $p4]), [[11, 10]]);
        $this->record($make(3, [$p4, $p5], [$p2, $p3]), [[25, 0]]);

        $standings = app(StandingsService::class);
        // Por defecto: ganados → diferencia de puntos → puntos a favor.
        $this->assertSame([$p1, $p5, $p4], array_slice(array_column($standings->individual($cat->fresh()), 'user_id'), 0, 3));
        // Un club tradicional ordena por puntos totales.
        $cat->update(['tiebreakers' => ['points', 'wins']]);
        $this->assertSame([$p4, $p5, $p1], array_slice(array_column($standings->individual($cat->fresh()), 'user_id'), 0, 3));
    }

    public function test_category_form_saves_tiebreakers_and_time_mode(): void
    {
        $this->actingAs($this->owner);
        $this->post(route('admin.categories.store', ['club' => $this->club->slug, 'tournament' => $this->tournament->slug]), [
            'name' => 'Americano', 'gender' => 'open', 'format' => 'fixed_americano', 'capacity' => 8,
            'match_format' => ['mode' => 'time', 'minutes' => 15, 'americano_points' => 24],
            'tiebreakers' => ['points', 'wins'],
        ])->assertSessionHas('success');
        $cat = TournamentCategory::where('name', 'Americano')->first();
        $this->assertSame(['points', 'wins'], $cat->tiebreakerOrder());
        $this->assertTrue($cat->isTimed());
        $this->assertSame(15, $cat->matchFormat('minutes'));

        $this->post(route('admin.categories.store', ['club' => $this->club->slug, 'tournament' => $this->tournament->slug]), [
            'name' => 'Mala', 'gender' => 'open', 'format' => 'knockout', 'capacity' => 8, 'tiebreakers' => ['inventado'],
        ])->assertSessionHasErrors('tiebreakers.0');
    }

    // ── Americano por tiempo ──────────────────────────────────────────

    public function test_timed_americano_starts_round_and_allows_draws(): void
    {
        $cat = $this->category(CategoryFormat::Americano, ['rounds' => 3, 'match_format' => ['mode' => 'time', 'minutes' => 15]]);
        $this->singles($cat, 8);
        app(DrawService::class)->generate($cat);

        $this->actingAs($this->owner);
        $this->post(route('admin.categories.round.start', ['club' => $this->club->slug, 'category' => $cat->id, 'round' => 1]))
            ->assertSessionHas('success');
        $r1 = $cat->matches()->where('round', 1)->get();
        $this->assertCount(2, $r1);
        $this->assertTrue($r1->every(fn ($m) => $m->status === MatchStatus::InPlay && $m->started_at?->equalTo(now())));
        $this->assertTrue($cat->matches()->where('round', 2)->get()->every(fn ($m) => $m->status === MatchStatus::Pending && ! $m->started_at));

        // Al sonar el tiempo quedan 9-9: empate, partido jugado sin ganador.
        $this->record($r1[0], [[9, 9]]);
        $m = $r1[0]->fresh();
        $this->assertSame(MatchStatus::Finished, $m->status);
        $this->assertNull($m->winner);
        $this->assertTrue($m->isDraw());
        $this->record($r1[1], [[12, 7]]);

        $rows = collect(app(StandingsService::class)->individual($cat->fresh()))->keyBy('user_id');
        foreach ($m->allPlayerIds() as $pid) {
            $this->assertSame(1, $rows[$pid]['played']);
            $this->assertSame(1, $rows[$pid]['drawn']);
            $this->assertSame(0, $rows[$pid]['won'] + $rows[$pid]['lost']);
        }

        $this->assertThrows(fn () => app(MatchResultService::class)->startRound($cat->fresh(), 1), BusinessRuleException::class, 'ya terminó');
        $this->assertThrows(fn () => app(MatchResultService::class)->startRound($cat->fresh(), 9), BusinessRuleException::class, 'no existe');
    }

    public function test_fixed_pairs_americano_draws_only_in_time_mode(): void
    {
        $timed = $this->category(CategoryFormat::FixedAmericano, ['name' => 'Tiempo', 'match_format' => ['mode' => 'time']]);
        $this->pairs($timed, 4);
        app(DrawService::class)->generate($timed);
        $this->assertSame(2, app(MatchResultService::class)->startRound($timed, 1));
        $m = $timed->matches()->where('round', 1)->first();
        $this->record($m, [[10, 10]]);
        $this->assertTrue($m->fresh()->isDraw());
        $row = collect(app(StandingsService::class)->forCategory($timed->fresh()))->firstWhere('registration_id', $m->team1_registration_id);
        $this->assertSame([1, 0, 1, 0], [$row['played'], $row['won'], $row['drawn'], $row['lost']]);

        $points = $this->category(CategoryFormat::FixedAmericano, ['name' => 'Puntos']);
        $this->pairs($points, 4);
        app(DrawService::class)->generate($points);
        $this->assertThrows(fn () => $this->record($points->matches()->first(), [[10, 10]]), BusinessRuleException::class, 'empatado');
    }

    // ── Rotación de canchas ───────────────────────────────────────────

    public function test_court_formula(): void
    {
        // Ronda 1: partido 1 en cancha 1, partido 2 en cancha 2; en la ronda 2 cada posición se corre una cancha.
        $this->assertSame([1, 2, 3], [AmericanoScheduler::courtFor(1, 1, 3), AmericanoScheduler::courtFor(1, 2, 3), AmericanoScheduler::courtFor(1, 3, 3)]);
        $this->assertSame([2, 3, 1], [AmericanoScheduler::courtFor(2, 1, 3), AmericanoScheduler::courtFor(2, 2, 3), AmericanoScheduler::courtFor(2, 3, 3)]);
    }

    /** @return array<int, array<int, int>> jugador o pareja → ronda → cancha */
    protected function courtsByRound(TournamentCategory $cat, bool $byTeam): array
    {
        $out = [];
        foreach ($cat->matches()->orderBy('round')->get() as $m) {
            $ids = $byTeam ? [$m->team1_registration_id, $m->team2_registration_id] : $m->allPlayerIds();
            foreach ($ids as $id) {
                $out[$id][$m->round] = $m->court_number;
            }
        }

        return $out;
    }

    public function test_fixed_pairs_never_repeat_court_in_consecutive_rounds(): void
    {
        foreach ([6, 8] as $n) {
            $cat = $this->category(CategoryFormat::FixedAmericano, ['name' => "Fijas $n"]);
            $this->pairs($cat, $n);
            app(DrawService::class)->generate($cat);
            foreach ($cat->matches()->get()->groupBy('round') as $round => $matches) {
                $this->assertEqualsCanonicalizing(range(1, $n / 2), $matches->pluck('court_number')->all(), "una cancha por partido en la ronda $round");
            }
            foreach ($this->courtsByRound($cat, true) as $team => $rounds) {
                foreach ($rounds as $r => $court) {
                    if (isset($rounds[$r + 1])) {
                        $this->assertNotSame($court, $rounds[$r + 1], "la pareja $team repite cancha en las rondas $r y ".($r + 1));
                    }
                }
            }
        }
    }

    public function test_rotating_americano_moves_players_between_courts(): void
    {
        foreach ([[8, 2], [12, 3]] as [$players, $courts]) {
            $cat = $this->category(CategoryFormat::Americano, ['name' => "Rotativo $players", 'rounds' => 6]);
            $this->singles($cat, $players);
            app(DrawService::class)->generate($cat, courtIds: array_map(fn ($c) => $c->id, array_slice($this->courts, 0, $courts)));
            $byPlayer = $this->courtsByRound($cat, false);
            $this->assertCount($players, $byPlayer);
            foreach ($byPlayer as $pid => $rounds) {
                $this->assertGreaterThan(1, count(array_unique($rounds)), "el jugador $pid juega siempre en la misma cancha");
            }
            // Cada posición se corre una cancha por ronda y la «Cancha N» se muestra con el nombre de la cancha real.
            $m = $cat->matches()->where('round', 2)->where('position', 1)->first();
            $this->assertSame(2, $m->court_number);
            $this->assertSame($this->courts[1]->name, $m->courtLabel());
            $this->assertSame([$this->courts[0]->id, $this->courts[1]->id, ...($courts === 3 ? [$this->courts[2]->id] : [])], $cat->fresh()->match_format['court_ids']);
        }
        // Sin canchas reales: «Cancha N».
        $cat = $this->category(CategoryFormat::Americano, ['name' => 'Sin canchas', 'rounds' => 2]);
        $this->singles($cat, 8);
        app(DrawService::class)->generate($cat);
        $this->assertSame('Cancha 2', $cat->matches()->where('round', 1)->where('position', 2)->first()->courtLabel());
    }
}
