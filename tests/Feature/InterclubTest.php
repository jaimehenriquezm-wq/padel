<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Exceptions\BusinessRuleException;
use App\Models\InterclubMatch;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Services\InterclubService;
use App\Services\Tournament\RegistrationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class InterclubTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected Tournament $t;

    protected TournamentCategory $cat;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
        $this->t = Tournament::create(['club_id' => $this->club->id, 'name' => 'Interclub El Sol', 'type' => 'interclub', 'starts_on' => '2026-12-20',
            'status' => 'registration', 'awards_ranking' => false, 'rival_club' => 'Pádel del Sol', 'is_home' => true]);
        $this->cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $this->t->id, 'name' => '4ª', 'level' => '4ª',
            'format' => CategoryFormat::RoundRobin, 'capacity' => null, 'price' => 0]);
    }

    protected function url(string $path): string
    {
        return '/c/'.$this->club->slug.$path;
    }

    public function test_scoreboard_counts_wins_and_what_is_needed(): void
    {
        $reg = app(RegistrationService::class)->register($this->cat->fresh(), $this->player('A'), $this->player('B'));
        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->t->slug}/interclub/partidos"), [
            'registration_id' => $reg->id, 'rival_names' => 'Pérez / Soto', 'scheduled_at' => '2026-12-20T10:00', 'court' => '2',
        ])->assertSessionHas('success');
        foreach (['Rojas / Díaz', 'Mora / Vega'] as $rival) {
            app(InterclubService::class)->add($this->t, ['category_id' => $this->cat->id, 'rival_names' => $rival]);
        }
        $first = InterclubMatch::where('tournament_registration_id', $reg->id)->firstOrFail();
        $this->assertSame($this->cat->id, $first->tournament_category_id);

        $this->actingAs($this->owner)->post($this->url("/admin/interclub/partidos/{$first->id}/resultado"), ['score' => '6-3 4-6 10-8'])->assertSessionHas('success');
        $this->assertSame('us', $first->fresh()->winner);
        $this->assertSame('6-3 4-6 10-8', $first->fresh()->score);

        $board = app(InterclubService::class)->scoreboard($this->t);
        $this->assertSame(['us' => 1, 'them' => 0, 'pending' => 2, 'total' => 3, 'to_win' => 2, 'need' => 1, 'decided' => null], $board);

        $second = InterclubMatch::where('rival_names', 'Rojas / Díaz')->first();
        app(InterclubService::class)->record($second, null, 'us');
        $this->assertSame('us', app(InterclubService::class)->scoreboard($this->t)['decided']);

        $this->get($this->url("/torneos/{$this->t->slug}"))
            ->assertInertia(fn ($p) => $p->where('scoreboard.us', 2)->has('interclub_matches', 3)->where('tournament.rival_club', 'Pádel del Sol'));
    }

    public function test_result_needs_a_clear_winner(): void
    {
        $m = app(InterclubService::class)->add($this->t, ['category_id' => $this->cat->id, 'rival_names' => 'X / Y']);
        $this->expectException(BusinessRuleException::class);
        app(InterclubService::class)->record($m, '6-4 4-6');
    }

    public function test_manual_matches_only_for_interclub(): void
    {
        $this->t->update(['type' => 'tournament']);
        $this->expectException(BusinessRuleException::class);
        app(InterclubService::class)->add($this->t->fresh(), ['rival_names' => 'X / Y']);
    }
}
