<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Enums\Role;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\FormatPreviewService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\MyMatchesService;
use App\Services\Tournament\RegistrationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class TournamentWizardTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite(); // la página del asistente aún no está en el manifiesto compilado
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    protected function url(string $path): string
    {
        return '/c/'.$this->club->slug.$path;
    }

    protected function payload(array $over = []): array
    {
        return array_replace_recursive([
            'format' => 'groups_knockout',
            'name' => 'Torneo de Verano',
            'type' => 'tournament',
            'starts_on' => '2026-12-20',
            'ends_on' => '2026-12-21',
            'venue' => 'Club Prueba, Av. Siempre Viva 123',
            'payment_info' => 'Transferencia a la cuenta del club.',
            'awards_ranking' => true,
            'allow_unavailability' => false,
            'is_public' => true,
            'categories' => [
                ['name' => '4ª', 'level' => '4ª', 'gender' => 'male', 'format' => 'groups_knockout', 'capacity' => 12, 'price' => 30000,
                    'group_size' => 3, 'qualifiers_per_group' => 2, 'match_format' => ['sets' => 3, 'games_per_set' => 6, 'golden_point' => true, 'super_tiebreak' => true, 'tiebreak_points' => 10]],
                ['name' => 'Damas', 'level' => '5ª', 'gender' => 'female', 'format' => 'knockout', 'capacity' => 8, 'price' => 0,
                    'has_consolation' => true, 'match_format' => ['sets' => 1, 'games_per_set' => 6]],
                ['name' => 'Americano', 'gender' => 'open', 'format' => 'americano', 'capacity' => 16, 'price' => 10000,
                    'match_format' => ['mode' => 'time', 'minutes' => 20], 'tiebreakers' => ['wins', 'game_diff']],
            ],
        ], $over);
    }

    public function test_wizard_page_renders_for_managers(): void
    {
        $this->actingAs($this->owner)->get($this->url('/admin/torneos/nuevo'))->assertOk()
            ->assertInertia(fn ($p) => $p->component('admin/tournaments/create')->has('formats')->has('levels')->where('defaults.group_size', 3));
    }

    public function test_creates_tournament_with_several_categories_and_opens_registration(): void
    {
        Storage::fake('public');
        $res = $this->actingAs($this->owner)->post($this->url('/admin/torneos/asistente'), $this->payload([
            'step' => 5, 'publish' => true, 'cover' => UploadedFile::fake()->image('flyer.jpg'),
        ]));

        $t = Tournament::where('name', 'Torneo de Verano')->firstOrFail();
        $res->assertRedirect(route('admin.tournaments.show', ['club' => $this->club->slug, 'tournament' => $t->slug]))->assertSessionHas('success');
        $this->assertSame('registration', $t->status->value);
        $this->assertSame('Club Prueba, Av. Siempre Viva 123', $t->venue);
        $this->assertSame('Transferencia a la cuenta del club.', $t->payment_info);
        $this->assertFalse($t->allow_unavailability);
        $this->assertSame($this->owner->id, $t->organizer_id);
        $this->assertNotNull($t->cover_path);
        Storage::disk('public')->assertExists($t->cover_path);

        $cats = $t->categories()->get();
        $this->assertCount(3, $cats);
        $this->assertSame(['4ª', 'Damas', 'Americano'], $cats->pluck('name')->all());
        $this->assertSame(CategoryFormat::GroupsKnockout, $cats[0]->format);
        $this->assertSame(3, $cats[0]->group_size);
        $this->assertSame(30000, $cats[0]->price);
        $this->assertSame(CategoryFormat::Knockout, $cats[1]->format);
        $this->assertTrue($cats[1]->has_consolation);
        $this->assertSame(1, (int) $cats[1]->matchFormat('sets'));
        // Súper tie-break: 11 puntos por defecto, configurable por categoría.
        $this->assertSame(10, (int) $cats[0]->matchFormat('tiebreak_points'));
        $this->assertSame(11, (int) $cats[1]->matchFormat('tiebreak_points'));
        $this->assertTrue($cats[2]->isTimed());
        $this->assertSame(['wins', 'game_diff'], $cats[2]->tiebreakerOrder());
        $this->assertTrue($t->registrationOpen());
    }

    public function test_creates_interclub_without_ranking(): void
    {
        $this->actingAs($this->owner)->post($this->url('/admin/torneos/asistente'), [
            'step' => 5, 'publish' => true, 'format' => 'round_robin', 'name' => 'Interclub El Sol', 'type' => 'interclub',
            'starts_on' => '2026-12-20', 'awards_ranking' => false, 'is_public' => true,
            'categories' => [['name' => '4ª', 'level' => '4ª', 'gender' => 'male', 'format' => 'round_robin', 'price' => 5000]],
        ])->assertRedirect();

        $t = Tournament::where('name', 'Interclub El Sol')->firstOrFail();
        $this->assertSame('interclub', $t->type->value);
        $this->assertFalse($t->awards_ranking);
        $this->assertSame(1, $t->categories()->count());
    }

    public function test_saves_as_draft_without_opening_registration(): void
    {
        // Como lo envía Inertia sin flyer: JSON.
        $this->actingAs($this->owner)->postJson($this->url('/admin/torneos/asistente'), $this->payload(['step' => 5, 'publish' => false]))
            ->assertRedirect();
        $t = Tournament::where('name', 'Torneo de Verano')->firstOrFail();
        $this->assertSame('draft', $t->status->value);
        $this->assertFalse($t->registrationOpen());
        $this->assertFalse($t->visibleTo(null));
    }

    public function test_validates_step_by_step_without_creating_anything(): void
    {
        $this->actingAs($this->owner);
        $post = fn (array $data) => $this->from($this->url('/admin/torneos/nuevo'))->post($this->url('/admin/torneos/asistente'), $data);

        // Paso 1: hay que elegir el tipo de evento.
        $post(['step' => 1, 'validate_only' => true])->assertSessionHasErrors('format');
        $post(['step' => 1, 'validate_only' => true, 'format' => 'knockout'])->assertSessionHasNoErrors()->assertRedirect($this->url('/admin/torneos/nuevo'));

        // Paso 2: datos del torneo (no exige todavía las categorías).
        $post(['step' => 2, 'validate_only' => true, 'format' => 'knockout', 'type' => 'tournament', 'starts_on' => '2026-12-20', 'ends_on' => '2026-12-19'])
            ->assertSessionHasErrors(['name', 'ends_on'])->assertSessionDoesntHaveErrors('categories');
        $post(['step' => 2, 'validate_only' => true] + array_merge($this->payload(), ['categories' => []]))->assertSessionHasNoErrors();

        // Paso 3: al menos una categoría; los errores quedan en la categoría correspondiente.
        $post(['step' => 3, 'validate_only' => true] + array_merge($this->payload(), ['categories' => []]))->assertSessionHasErrors('categories');
        $bad = $this->payload();
        $bad['categories'][1]['capacity'] = 1;
        $bad['categories'][2]['match_format']['minutes'] = 500;
        $bad['categories'][0]['match_format']['tiebreak_points'] = 40;
        $post(['step' => 4, 'validate_only' => true] + $bad)->assertSessionHasErrors(['categories.1.capacity', 'categories.2.match_format.minutes', 'categories.0.match_format.tiebreak_points']);

        // Sin paso final no se crea: validate_only sólo valida.
        $post(['step' => 4, 'validate_only' => true] + $this->payload())->assertSessionHasNoErrors();
        $post(['step' => 4] + $this->payload())->assertSessionHasErrors('step');
        $this->assertSame(0, Tournament::count());
    }

    public function test_rejects_duplicate_categories(): void
    {
        $data = $this->payload(['step' => 5, 'publish' => true]);
        $data['categories'][1] = $data['categories'][0];
        $this->actingAs($this->owner)->post($this->url('/admin/torneos/asistente'), $data)->assertSessionHas('error');
        $this->assertSame(0, Tournament::count());
    }

    public function test_only_staff_who_manage_tournaments_can_use_the_wizard(): void
    {
        $reception = User::create(['name' => 'Recepción', 'email' => 'recep@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $reception, [Role::Reception->value]);
        $player = $this->player();

        foreach ([$reception, $player] as $u) {
            $this->actingAs($u)->get($this->url('/admin/torneos/nuevo'))->assertForbidden();
            $this->actingAs($u)->post($this->url('/admin/torneos/asistente'), $this->payload(['step' => 5, 'publish' => true]))->assertForbidden();
            $this->actingAs($u)->get($this->url('/admin/torneos/vista-previa?format=knockout&teams=8'))->assertForbidden();
        }
        $this->assertSame(0, Tournament::count());
    }

    public function test_preview_in_words_follows_the_draw_rules(): void
    {
        $this->actingAs($this->owner);
        $get = fn (string $q) => $this->getJson($this->url('/admin/torneos/vista-previa?'.$q))->assertOk()->json();

        $r = $get('format=groups_knockout&teams=12&group_size=3&qualifiers_per_group=2');
        $this->assertStringContainsString('Con 12 parejas se arman 4 grupos de 3.', $r['lines'][0]);
        $this->assertStringContainsString('2 partidos', $r['lines'][1]);
        $this->assertStringContainsString('cuartos de final', $r['lines'][2]);

        $this->assertStringContainsString('súper tie-break a 11 puntos', implode(' ', $r['lines']));
        $r = $get('format=groups_knockout&teams=12&match_format[tiebreak_points]=15');
        $this->assertStringContainsString('súper tie-break a 15 puntos', implode(' ', $r['lines']));

        $r = $get('format=groups_knockout&teams=7&group_size=3');
        $this->assertStringContainsString('2 grupos (uno de 4 y uno de 3)', $r['lines'][0]);

        // 3 grupos × 2 clasificados = 6: 2 pasan directo a semifinal.
        $r = $get('format=groups_knockout&teams=9&group_size=3&qualifiers_per_group=2');
        $this->assertStringContainsString('las 2 mejores pasan directo a semifinal', implode(' ', $r['lines']));

        $r = $get('format=americano&teams=12&match_format[mode]=time&match_format[minutes]=15');
        $this->assertStringContainsString('3 canchas', $r['lines'][0]);
        $this->assertStringContainsString('15 minutos', implode(' ', $r['lines']));

        $r = $get('format=knockout&teams=1');
        $this->assertSame(['Se necesitan al menos 2 parejas para armar los partidos.'], $r['lines']);
    }

    // ── Inscripción por pasos ─────────────────────────────────────────

    protected function openTournament(): Tournament
    {
        return Tournament::create(['club_id' => $this->club->id, 'name' => 'Abierto', 'starts_on' => '2026-12-20', 'ends_on' => '2026-12-21', 'status' => 'registration']);
    }

    public function test_player_finds_partner_and_registers_with_partner_id(): void
    {
        $t = $this->openTournament();
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => '4ª', 'format' => 'knockout', 'capacity' => 8]);
        $me = $this->player('Ana');
        $partner = User::create(['name' => 'Bárbara Soto', 'email' => 'barbara@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $partner, [Role::Player->value]);
        $outsider = User::create(['name' => 'Bárbara Externa', 'email' => 'externa@example.com']);

        $found = $this->actingAs($me)->getJson($this->url("/torneos/{$t->slug}/buscar-pareja?q=Bárbara&category_id={$cat->id}"))->assertOk()->json();
        $this->assertSame([$partner->id], array_column($found, 'id'));
        $this->assertArrayNotHasKey('email', $found[0]);
        // Por correo sólo con coincidencia exacta.
        $this->assertCount(0, $this->getJson($this->url("/torneos/{$t->slug}/buscar-pareja?q=barbara@"))->json());
        $this->assertCount(1, $this->getJson($this->url("/torneos/{$t->slug}/buscar-pareja?q=BARBARA@example.com"))->json());

        $this->post($this->url("/torneos/{$t->slug}/inscribirme"), ['category_id' => $cat->id, 'partner_id' => $outsider->id])->assertSessionHas('error');
        // Nunca entró a su cuenta: el buscador lo avisa y no se puede inscribir hasta que la active.
        $this->assertStringContainsString('no activa su cuenta', $found[0]['warning']);
        $this->post($this->url("/torneos/{$t->slug}/inscribirme"), ['category_id' => $cat->id, 'partner_id' => $partner->id])->assertSessionHas('error');
        $partner->forceFill(['last_login_at' => now()])->save();
        // Con cuenta pero sin teléfono tampoco.
        $this->post($this->url("/torneos/{$t->slug}/inscribirme"), ['category_id' => $cat->id, 'partner_id' => $partner->id])->assertSessionHas('error');
        $partner->update(['phone' => '+56 9 8765 4321']);
        $this->post($this->url("/torneos/{$t->slug}/inscribirme"), ['category_id' => $cat->id, 'partner_id' => $partner->id])->assertSessionHas('success');
        $reg = $cat->registrations()->first();
        $this->assertSame([$me->id, $partner->id], [$reg->player1_id, $reg->player2_id]);

        $this->get($this->url("/torneos/{$t->slug}"))->assertOk()
            ->assertInertia(fn ($p) => $p->has('categories.0.how_to_play')->where('tournament.payment_info', null)
                ->where('my_matches.0.registration.id', $reg->id)->where('my_matches.0.drawn', false)->where('my_matches.0.next', null));
    }

    public function test_registration_rules_are_configurable_per_tournament(): void
    {
        $t = $this->openTournament();
        $this->assertTrue($t->require_accounts);
        $this->assertSame('simple', $t->unavailability_mode);
        $base = ['name' => 'Abierto', 'type' => 'tournament', 'status' => 'registration', 'starts_on' => '2026-12-20', 'ends_on' => '2026-12-21'];
        $this->actingAs($this->owner)->put($this->url("/admin/torneos/{$t->slug}"), $base + ['unavailability_until' => '2026-12-01T12:00'])
            ->assertSessionHasErrors('unavailability_until');
        $this->put($this->url("/admin/torneos/{$t->slug}"), $base + ['require_accounts' => false, 'unavailability_mode' => 'flexible', 'unavailability_until' => '2026-12-21T12:00'])
            ->assertSessionHasNoErrors();
        $t->refresh();
        $this->assertFalse($t->require_accounts);
        $this->assertSame(['flexible', '2026-12-21 12:00'], [$t->unavailability_mode, $t->unavailability_until->format('Y-m-d H:i')]);

        // Sin exigir cuenta, se puede inscribir a la pareja sólo con su correo.
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => '4ª', 'format' => 'knockout', 'capacity' => 8]);
        $this->actingAs($this->player('Ana'))->post($this->url("/torneos/{$t->slug}/inscribirme"), [
            'category_id' => $cat->id, 'partner_email' => 'nueva@example.com', 'partner_name' => 'Nueva',
        ])->assertSessionHas('success');
    }

    // ── Mis partidos ──────────────────────────────────────────────────

    public function test_my_matches_shows_next_match_rivals_group_and_results(): void
    {
        $t = $this->openTournament();
        $t->update(['venue' => 'Club Prueba']);
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => '4ª', 'format' => 'groups_knockout',
            'capacity' => 16, 'group_size' => 3]);
        $svc = app(RegistrationService::class);
        $me = $this->player('Yo');
        $regs = [$svc->register($cat, $me, $this->player('Compa'))];
        for ($i = 0; $i < 5; $i++) {
            $regs[] = $svc->register($cat, $this->player("A$i"), $this->player("B$i"));
        }
        app(DrawService::class)->generate($cat);
        $mine = TournamentMatch::where('tournament_category_id', $cat->id)
            ->where(fn ($q) => $q->where('team1_registration_id', $regs[0]->id)->orWhere('team2_registration_id', $regs[0]->id))->orderBy('id')->get();
        $this->assertCount(2, $mine); // grupo de 3
        app(MatchResultService::class)->record($mine[0]->fresh(), [[6, 3], [6, 4]]);
        $mine[1]->update(['scheduled_at' => '2026-12-20 18:00', 'court_id' => $this->courts[0]->id]);
        $rivalIds = $mine[1]->fresh()->playerIds($mine[1]->team1_registration_id === $regs[0]->id ? 2 : 1);

        $this->actingAs($me)->get($this->url("/torneos/{$t->slug}"))->assertOk()
            ->assertInertia(fn ($p) => $p->has('my_matches', 1)
                ->where('my_matches.0.next.id', $mine[1]->id)
                ->where('my_matches.0.next.time', '18:00')
                ->where('my_matches.0.next.court', 'Cancha 1')
                ->where('my_matches.0.next.venue', 'Club Prueba')
                ->has('my_matches.0.next.rivals', 2)
                ->where('my_matches.0.next.rivals.0.id', fn ($id) => in_array($id, $rivalIds, true))
                ->has('my_matches.0.next.rivals.0.effectiveness')
                ->has('my_matches.0.next.rivals.0.profile_url')
                ->has('my_matches.0.results', 1)
                ->where('my_matches.0.record.played', 1)
                ->has('my_matches.0.group.rows', 3)
                ->where('my_matches.0.group.rows', fn ($rows) => collect($rows)->where('mine', true)->count() === 1
                    && collect($rows)->firstWhere('mine', true)['registration_id'] === $regs[0]->id)
                ->where('my_matches.0.partner.name', $regs[0]->player2->name));

        // Mi cuenta muestra el mismo bloque, con el torneo.
        $this->get($this->url('/mi-cuenta'))->assertOk()
            ->assertInertia(fn ($p) => $p->where('my_matches.0.tournament.slug', $t->slug)->where('my_matches.0.next.id', $mine[1]->id));

        // Otro jugador que no juega no ve bloques.
        $this->actingAs($this->player('Mirón'))->get($this->url("/torneos/{$t->slug}"))->assertInertia(fn ($p) => $p->where('my_matches', []));
    }

    public function test_effectiveness_counts_games_won_over_played(): void
    {
        $t = $this->openTournament();
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => '4ª', 'format' => 'knockout', 'capacity' => 8]);
        $svc = app(RegistrationService::class);
        $a = $svc->register($cat, $this->player(), $this->player());
        $svc->register($cat, $this->player(), $this->player());
        app(DrawService::class)->generate($cat);
        $m = TournamentMatch::where('tournament_category_id', $cat->id)->first();
        app(MatchResultService::class)->record($m, [[6, 4], [6, 2]]);
        $side = $m->team1_registration_id === $a->id ? 1 : 2;
        $eff = app(MyMatchesService::class)->effectiveness($this->club->id, [$a->player1_id]);
        $this->assertSame($side === 1 ? 67 : 33, $eff[$a->player1_id]);
    }

    public function test_summary_line_for_registration(): void
    {
        $c = new TournamentCategory(['format' => CategoryFormat::GroupsKnockout, 'group_size' => 3, 'qualifiers_per_group' => 2]);
        $this->assertSame('Grupos de 3, pasan 2 por grupo a una llave · al mejor de 3 sets', app(FormatPreviewService::class)->summary($c));
    }
}
