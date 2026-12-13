<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Enums\SanctionReason;
use App\Enums\SanctionType;
use App\Enums\StageReached;
use App\Exceptions\BusinessRuleException;
use App\Models\RankingPoint;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Services\RankingService;
use App\Services\SanctionService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Services\Tournament\StandingsService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class TournamentTest extends TestCase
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
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => '4ª', 'level' => '4ª',
            'format' => $format, 'capacity' => 32, 'price' => 0,
        ], $over));
    }

    protected function pairs(TournamentCategory $cat, int $n): array
    {
        $svc = app(RegistrationService::class);
        $out = [];
        for ($i = 0; $i < $n; $i++) {
            $out[] = $svc->register($cat, $this->player("A$i"), $this->player("B$i"));
        }

        return $out;
    }

    protected function win(TournamentMatch $m, int $side = 1): void
    {
        app(MatchResultService::class)->record($m->fresh(), $side === 1 ? [[6, 3], [6, 4]] : [[3, 6], [4, 6]]);
    }

    public function test_knockout_with_byes_advances_to_champion_and_awards_ranking(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 6);
        app(DrawService::class)->generate($cat);

        $first = $cat->matches()->where('round', 1)->orderBy('position')->get();
        $this->assertCount(4, $first);
        $this->assertSame(2, $first->where('status', MatchStatus::Bye)->count());

        // jugar todo: gana siempre el equipo 1
        foreach ([1, 2, 3] as $round) {
            foreach ($cat->matches()->where('round', $round)->where('status', '!=', 'bye')->get() as $m) {
                $this->win($m);
            }
        }
        $final = $cat->matches()->where('round', 3)->first();
        $this->assertSame(MatchStatus::Finished, $final->status);
        $this->assertSame('Final', $final->roundLabel());

        $stages = app(RankingService::class)->stagesReached($cat->fresh());
        $this->assertSame(2, count(array_filter($stages, fn ($s) => $s === StageReached::Champion)));
        app(RankingService::class)->closeTournament($this->tournament->fresh());
        $this->assertSame(100, (int) RankingPoint::where('user_id', $final->team1_player1_id)->sum('points'));
    }

    public function test_cannot_edit_result_when_next_round_played(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        [$a, $b] = $cat->matches()->where('round', 1)->orderBy('position')->get()->all();
        $this->win($a);
        $this->win($b, 2);
        $this->win($cat->matches()->where('round', 2)->first());
        $this->assertThrows(fn () => app(MatchResultService::class)->record($a->fresh(), [[2, 6], [2, 6]]), BusinessRuleException::class, 'siguiente');
    }

    public function test_groups_then_knockout_from_standings(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout, ['group_size' => 4, 'qualifiers_per_group' => 2]);
        $this->pairs($cat, 8);
        app(DrawService::class)->generate($cat);
        $this->assertSame(2, $cat->groups()->count());
        $this->assertSame(12, $cat->matches()->where('stage', 'group')->count()); // 6 por grupo

        $this->assertThrows(fn () => app(DrawService::class)->generateKnockoutFromGroups($cat), BusinessRuleException::class, 'Faltan');
        foreach ($cat->matches()->where('stage', 'group')->get() as $m) {
            $this->win($m);
        }
        $standings = app(StandingsService::class)->forGroup($cat->groups()->first());
        $this->assertCount(4, $standings);
        $this->assertSame(1, $standings[0]['position']);

        app(DrawService::class)->generateKnockoutFromGroups($cat);
        $semis = $cat->matches()->where('stage', 'knockout')->where('round', 1)->get();
        $this->assertCount(2, $semis);
        foreach ($semis as $m) {
            $g1 = $m->team1->category->groups->first(fn ($g) => $g->registrations->contains($m->team1_registration_id));
            $g2 = $m->team2->category->groups->first(fn ($g) => $g->registrations->contains($m->team2_registration_id));
            $this->assertNotSame($g1->id, $g2->id);
        }
    }

    public function test_americano_standings_by_points(): void
    {
        $cat = $this->category(CategoryFormat::Americano, ['rounds' => 3]);
        $svc = app(RegistrationService::class);
        foreach (range(1, 8) as $i) {
            $svc->register($cat, $this->player("P$i"));
        }
        app(DrawService::class)->generate($cat);
        $this->assertSame(6, $cat->matches()->count());
        foreach ($cat->matches()->get() as $m) {
            app(MatchResultService::class)->record($m, [[14, 10]]);
        }
        $table = app(StandingsService::class)->individual($cat);
        $this->assertCount(8, $table);
        $this->assertGreaterThanOrEqual($table[7]['points_for'], $table[0]['points_for']);
        // 6 partidos × (14 + 14 + 10 + 10) puntos individuales
        $this->assertSame(288, array_sum(array_column($table, 'points_for')));
    }

    public function test_mexicano_next_round_requires_previous_finished(): void
    {
        $cat = $this->category(CategoryFormat::Mexicano, ['rounds' => 3]);
        $svc = app(RegistrationService::class);
        foreach (range(1, 8) as $i) {
            $svc->register($cat, $this->player("M$i"));
        }
        app(DrawService::class)->generate($cat);
        $this->assertThrows(fn () => app(DrawService::class)->nextMexicanoRound($cat), BusinessRuleException::class, 'anterior');
        foreach ($cat->matches()->get() as $m) {
            app(MatchResultService::class)->record($m, [[15, 9]]);
        }
        app(DrawService::class)->nextMexicanoRound($cat);
        $this->assertSame(4, $cat->matches()->count());
    }

    public function test_registration_rules(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['capacity' => 2, 'gender' => 'female']);
        $svc = app(RegistrationService::class);
        $this->assertThrows(fn () => $svc->register($cat, $this->player('H', 'male'), $this->player('M', 'female')), BusinessRuleException::class, 'género');

        $p = $this->player('Agresivo');
        app(SanctionService::class)->apply($this->club, $p, ['type' => SanctionType::Temporary->value, 'scope' => 'tournaments',
            'reason' => SanctionReason::VerbalAggression->value, 'ends_at' => now()->addMonth()]);
        $this->assertThrows(fn () => $svc->register($cat, $p, $this->player()), BusinessRuleException::class, 'inscribirse');

        $svc->register($cat, $this->player(), $this->player());
        $second = $svc->register($cat, $this->player(), $this->player());
        $third = $svc->register($cat, $this->player(), $this->player());
        $this->assertSame('waitlist', $third->status->value);
        $svc->withdraw($second);
        $this->assertSame('confirmed', $third->fresh()->status->value);
    }

    public function test_pair_singles_balanced(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $svc = app(RegistrationService::class);
        foreach (range(1, 4) as $i) {
            $svc->register($cat, $this->player("S$i"), null, lookingForPartner: true);
        }
        $pairs = $svc->pairSingles($cat, balanced: true);
        $this->assertCount(2, $pairs);
        $this->assertSame(2, $cat->activeRegistrations()->whereNotNull('player2_id')->count());
    }

    public function test_scheduling_avoids_player_clashes_and_blocks_courts(): void
    {
        $cat = $this->category(CategoryFormat::RoundRobin);
        $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        $res = app(SchedulingService::class)->schedule($this->tournament, [$this->courts[0]->id, $this->courts[1]->id], '2026-12-20', '09:00', '14:00', 60);
        $this->assertSame(6, $res['scheduled']);
        $matches = $cat->matches()->get();
        foreach ($matches as $m) {
            $clash = $matches->first(fn ($o) => $o->id !== $m->id && $o->scheduled_at->eq($m->scheduled_at) && array_intersect($o->allPlayerIds(), $m->allPlayerIds()));
            $this->assertNull($clash);
        }
        $this->assertSame(6, \App\Models\CourtBlock::where('tournament_id', $this->tournament->id)->count());
    }
}
