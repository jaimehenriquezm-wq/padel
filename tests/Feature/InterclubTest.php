<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Exceptions\BusinessRuleException;
use App\Models\InterclubMatch;
use App\Models\InterclubPair;
use App\Models\InterclubTeam;
use App\Models\Payment;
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
            'status' => 'registration', 'awards_ranking' => false, 'is_home' => true]);
        $this->cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $this->t->id, 'name' => '4ª', 'level' => '4ª',
            'format' => CategoryFormat::RoundRobin, 'capacity' => null, 'price' => 0]);
    }

    protected function url(string $path): string
    {
        return '/c/'.$this->club->slug.$path;
    }

    protected function service(): InterclubService
    {
        return app(InterclubService::class);
    }

    public function test_two_team_series_scoreboard(): void
    {
        $own = $this->service()->ownTeam($this->t);
        $this->assertSame($this->club->name, $own->name);
        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->t->slug}/interclub/equipos"), ['name' => 'Pádel del Sol'])->assertSessionHas('success');
        $sol = InterclubTeam::where('name', 'Pádel del Sol')->firstOrFail();

        $reg = app(RegistrationService::class)->register($this->cat->fresh(), $this->player('A'), $this->player('B'));
        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->t->slug}/interclub/partidos"), [
            'category_id' => $this->cat->id, 'label' => 'Partido 1', 'team1_id' => $own->id, 'team2_id' => $sol->id,
            'team1_registration_id' => $reg->id, 'team2_names' => 'Pérez / Soto', 'scheduled_at' => '2026-12-20T10:00', 'court' => '2',
        ])->assertSessionHas('success');
        foreach (['Rojas / Díaz', 'Mora / Vega'] as $rival) {
            $this->service()->add($this->t, ['category_id' => $this->cat->id, 'team1_id' => $own->id, 'team2_id' => $sol->id, 'team2_names' => $rival]);
        }
        $first = InterclubMatch::where('team1_registration_id', $reg->id)->firstOrFail();

        $this->actingAs($this->owner)->post($this->url("/admin/interclub/partidos/{$first->id}/resultado"), ['score' => '6-3 4-6 10-8'])->assertSessionHas('success');
        $this->assertSame(1, $first->fresh()->winner);

        $s = $this->service()->standings($this->t);
        $this->assertSame([1, 0], array_column($s['teams'], 'won'));
        $this->assertSame([2, 1, null], [$s['to_win'], $s['need'], $s['decided']]);

        $this->service()->record(InterclubMatch::where('team2_names', 'Rojas / Díaz')->first(), null, 1);
        $this->assertSame($own->id, $this->service()->standings($this->t)['decided']);

        $this->get($this->url("/torneos/{$this->t->slug}"))
            ->assertInertia(fn ($p) => $p->where('standings.teams.0.won', 2)->has('interclub_matches', 3)->has('interclub_teams', 2));
    }

    public function test_four_teams_table(): void
    {
        $own = $this->service()->ownTeam($this->t);
        $this->service()->addTeams($this->t, 'Sol, Norte; Sur, sol');
        $teams = $this->service()->teams($this->t)->keyBy('name');
        $this->assertCount(4, $teams);

        $m1 = $this->service()->add($this->t, ['category_id' => $this->cat->id, 'team1_id' => $teams['Sol']->id, 'team2_id' => $teams['Norte']->id,
            'team1_names' => 'A / B', 'team2_names' => 'C / D']);
        $this->service()->record($m1, '3-6 2-6');
        $m2 = $this->service()->add($this->t, ['category_id' => $this->cat->id, 'team1_id' => $own->id, 'team2_id' => $teams['Norte']->id, 'team2_names' => 'E / F']);
        $this->service()->record($m2, '7-5 6-4');

        $s = $this->service()->standings($this->t);
        $this->assertNull($s['to_win']);
        $won = collect($s['teams'])->pluck('won', 'name');
        $this->assertSame(1, $won['Norte']);
        $this->assertSame(1, $won[$own->name]);
        $this->assertSame(0, $won['Sol']);

        $this->expectException(BusinessRuleException::class);
        $this->service()->removeTeam($teams['Norte']);
    }

    public function test_numbered_pairs_and_matches_by_pair(): void
    {
        $own = $this->service()->ownTeam($this->t);
        $sol = $this->service()->addTeam($this->t, 'Sol');
        $regs = [];
        for ($i = 0; $i < 3; $i++) {
            $regs[] = app(RegistrationService::class)->register($this->cat->fresh(), $this->player("A$i"), $this->player("B$i"));
        }
        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->t->slug}/interclub/parejas"), [
            'category_id' => $this->cat->id, 'team_id' => $sol->id, 'count' => 7,
        ])->assertSessionHas('success');

        $pairs = collect($this->service()->presentPairs($this->t));
        $this->assertSame([1, 2, 3], $pairs->where('team_id', $own->id)->pluck('number')->all());
        $this->assertTrue($pairs->where('team_id', $own->id)->every('from_roster'));
        $this->assertSame(range(1, 7), $pairs->where('team_id', $sol->id)->pluck('number')->values()->all());

        $p1 = $pairs->where('team_id', $own->id)->firstWhere('number', 1);
        $p5 = $pairs->where('team_id', $sol->id)->firstWhere('number', 5);
        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->t->slug}/interclub/partidos"), [
            'pair1_id' => $p1['id'], 'pair2_id' => $p5['id'], 'label' => 'Partido 1',
        ])->assertSessionHas('success');
        $m = InterclubMatch::firstOrFail();
        $this->assertSame([$own->id, $sol->id, $this->cat->id, $regs[0]->id], [$m->team1_id, $m->team2_id, $m->tournament_category_id, $m->team1_registration_id]);
        $this->assertStringStartsWith('Pareja 5', $m->pairName(2));

        $pairs = collect($this->service()->presentPairs($this->t));
        $this->assertSame(1, $pairs->firstWhere('id', $p5['id'])['matches']);

        $this->expectException(BusinessRuleException::class);
        $this->service()->removePair(InterclubPair::find($p5['id']));
    }

    public function test_paste_fixture_creates_categories_pairs_and_matches(): void
    {
        $own = $this->service()->ownTeam($this->t);
        $sol = $this->service()->addTeam($this->t, 'Pádel del Sol');
        $text = "HORARIO\tCANCHA\n"
            ."08:00-09:00\tCancha 1\t5ª\tFelipe Ávila / Pilar Verdejo\tCristian Balbontín / Héctor Tudela\n"
            ."08:00 | 2 | Damas C | Matilda Lavín / Rafi Henríquez vs Javiera Parra / Carolina Montecinos\n"
            ."10:00 | Cancha 1 | 5ª | Felipe Ávila / Pilar Verdejo | Diego Tapia / Gustavo Shele\n"
            ."12:00 | Cancha 3 | CANCHA LIBRE\n";

        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->t->slug}/interclub/fixture"), [
            'text' => $text, 'team1_id' => $own->id, 'team2_id' => $sol->id, 'date' => '2026-12-20',
        ])->assertSessionHas('success');

        $this->assertSame(3, InterclubMatch::count());
        $this->assertSame(2, TournamentCategory::where('tournament_id', $this->t->id)->whereIn('name', ['5ª', 'Damas C'])->count());
        $this->assertSame('female', TournamentCategory::where('name', 'Damas C')->first()->gender->value);
        // Felipe/Pilar se repite: es la misma pareja (Pareja 1 de Padelíssimo en 5ª).
        $pairs = collect($this->service()->presentPairs($this->t));
        $felipe = $pairs->firstWhere('names', 'Felipe Ávila / Pilar Verdejo');
        $this->assertSame(2, $felipe['matches']);
        $this->assertSame(1, $felipe['number']);
        $first = InterclubMatch::orderBy('id')->first();
        $this->assertSame(['2026-12-20 08:00', '1'], [$first->scheduled_at->format('Y-m-d H:i'), $first->court]);

        // Después se vincula con la inscripción de la nómina, sin duplicar la pareja.
        $cat5 = TournamentCategory::where('name', '5ª')->where('tournament_id', $this->t->id)->first();
        $reg = app(RegistrationService::class)->register($cat5->fresh(), $this->player('Felipe'), $this->player('Pilar'));
        $this->service()->pairs($this->t); // crea la pareja automática de la nómina
        $this->actingAs($this->owner)->post($this->url("/admin/interclub/parejas/{$felipe['id']}/vincular"), ['registration_id' => $reg->id])->assertSessionHas('success');
        $own5 = collect($this->service()->presentPairs($this->t))->where('team_id', $own->id)->where('category_id', $cat5->id);
        $this->assertCount(1, $own5);
        $this->assertTrue($own5->first()['from_roster']);
        $this->assertSame(2, InterclubMatch::where('team1_registration_id', $reg->id)->count());
    }

    public function test_paste_fixture_reports_bad_lines(): void
    {
        $own = $this->service()->ownTeam($this->t);
        $sol = $this->service()->addTeam($this->t, 'Sol');
        $this->expectException(BusinessRuleException::class);
        $this->service()->importFixture($this->t, 'sin hora | 1 | 5ª | A / B | C / D', $own->id, $sol->id);
    }

    public function test_interclub_has_no_online_registration(): void
    {
        $this->assertFalse($this->t->fresh()->registrationOpen());
        $this->expectException(BusinessRuleException::class);
        app(RegistrationService::class)->register($this->cat->fresh(), $this->player('A'), $this->player('B'), staff: false);
    }

    public function test_registration_is_charged_per_person(): void
    {
        $this->cat->update(['price' => 30000]);
        $a = $this->player('A');
        $b = $this->player('B');
        $reg = app(RegistrationService::class)->register($this->cat->fresh(), $a, $b);

        $this->actingAs($this->owner)->post($this->url("/admin/inscripciones/{$reg->id}/pagos"), ['amount' => 15000, 'method' => 'cash', 'user_id' => $b->id])
            ->assertSessionHas('success');
        $this->assertSame(15000, (int) Payment::where('user_id', $b->id)->sum('amount'));
        $this->assertSame(15000, $reg->fresh()->paid);

        // Alguien que no es de la pareja no puede figurar como pagador.
        $this->actingAs($this->owner)->post($this->url("/admin/inscripciones/{$reg->id}/pagos"), ['amount' => 15000, 'method' => 'cash', 'user_id' => $this->owner->id])
            ->assertSessionHas('error');

        // «Los dos juntos» reparte el monto en un pago por jugador.
        $reg2 = app(RegistrationService::class)->register($this->cat->fresh(), $this->player('C'), $this->player('D'));
        $this->actingAs($this->owner)->post($this->url("/admin/inscripciones/{$reg2->id}/pagos"), ['amount' => 30000, 'method' => 'transfer']);
        $this->assertSame([15000, 15000], Payment::where('payable_id', $reg2->id)->where('payable_type', $reg2->getMorphClass())->pluck('amount')->map(fn ($x) => (int) $x)->all());
        $this->assertEqualsCanonicalizing([$reg2->player1_id, $reg2->player2_id], Payment::where('payable_id', $reg2->id)->where('payable_type', $reg2->getMorphClass())->pluck('user_id')->all());
    }

    public function test_validations(): void
    {
        $own = $this->service()->ownTeam($this->t);
        try {
            $this->service()->add($this->t, ['team1_id' => $own->id, 'team2_id' => $own->id]);
            $this->fail('Mismo equipo');
        } catch (BusinessRuleException) {
        }
        $sol = $this->service()->addTeam($this->t, 'Sol');
        $m = $this->service()->add($this->t, ['team1_id' => $own->id, 'team2_id' => $sol->id]);
        try {
            $this->service()->record($m, '6-4 4-6');
            $this->fail('Sin ganador claro');
        } catch (BusinessRuleException) {
        }
        $this->t->update(['type' => 'tournament']);
        $this->expectException(BusinessRuleException::class);
        $this->service()->add($this->t->fresh(), ['team1_id' => $own->id, 'team2_id' => $sol->id]);
    }

    public function test_wizard_creates_rival_teams(): void
    {
        $this->actingAs($this->owner)->post($this->url('/admin/torneos/asistente'), [
            'step' => 5, 'publish' => true, 'format' => 'round_robin', 'name' => 'Interclub Verano', 'type' => 'interclub',
            'starts_on' => '2026-12-20', 'awards_ranking' => false, 'is_public' => true, 'is_home' => true, 'rival_teams' => 'Sol, Norte',
            'categories' => [['name' => '4ª', 'level' => '4ª', 'gender' => 'male', 'format' => 'round_robin', 'price' => 5000]],
        ])->assertRedirect();
        $t = Tournament::where('name', 'Interclub Verano')->firstOrFail();
        $this->assertTrue($t->is_home);
        $this->assertSame([$this->club->name, 'Sol', 'Norte'], $this->service()->teams($t)->pluck('name')->all());
    }
}
