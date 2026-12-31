<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Exceptions\BusinessRuleException;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\RankingPoint;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\User;
use App\Notifications\CategoryChangedNotification;
use App\Services\PlayerCategoryService;
use App\Services\RankingService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\EligibilityService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Support\PlayerCategory;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class PlayerCategoryTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected Tournament $tournament;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite(); // páginas nuevas (club/player) aún no están en el manifiesto compilado
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
        $this->tournament = Tournament::create([
            'club_id' => $this->club->id, 'name' => 'Torneo de Verano', 'starts_on' => '2026-12-20', 'ends_on' => '2026-12-21',
            'status' => 'registration',
        ]);
    }

    protected function category(string $level = '4ª', CategoryFormat $format = CategoryFormat::Knockout): TournamentCategory
    {
        return TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => $level, 'level' => $level,
            'format' => $format, 'capacity' => 32, 'price' => 0,
        ]);
    }

    protected function ofCategory(?string $category, string $name = 'Jugador'): User
    {
        $u = $this->player($name);
        ClubMembership::where('club_id', $this->club->id)->where('user_id', $u->id)->update(['category' => $category]);

        return $u->fresh();
    }

    protected function setting(string $key, mixed $value): void
    {
        $this->club->update(['settings' => array_merge($this->club->settings ?? [], [$key => $value])]);
        $this->club->refresh();
    }

    /** Títulos ganados en un nivel (puntos de campeón en categorías distintas). */
    protected function titles(User $u, string $level, int $n): void
    {
        for ($i = 0; $i < $n; $i++) {
            $t = Tournament::create(['club_id' => $this->club->id, 'name' => "Anterior $i", 'starts_on' => '2026-10-01', 'status' => 'finished']);
            $c = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => $level, 'level' => $level,
                'format' => CategoryFormat::Knockout, 'capacity' => 8]);
            RankingPoint::create(['club_id' => $this->club->id, 'user_id' => $u->id, 'tournament_id' => $t->id, 'tournament_category_id' => $c->id,
                'level' => $level, 'points' => 100, 'stage_reached' => 'champion', 'awarded_on' => '2026-10-01']);
        }
    }

    protected function register(TournamentCategory $c, User $a, ?User $b = null, bool $looking = false)
    {
        return app(RegistrationService::class)->register($c->fresh(), $a, $b, $looking);
    }

    protected function assertRejected(callable $fn, string $contains): void
    {
        try {
            $fn();
            $this->fail('Se esperaba BusinessRuleException');
        } catch (BusinessRuleException $e) {
            $this->assertStringContainsString($contains, $e->getMessage());
        }
    }

    // ── Elegibilidad ────────────────────────────────────────────────────

    public function test_average_mode_allows_compensation_and_rejects_better_pairs(): void
    {
        $cat = $this->category('4ª');
        $three = $this->ofCategory('3ª', 'Tres');
        $five = $this->ofCategory('5ª', 'Cinco');
        $four = $this->ofCategory('4ª', 'Cuatro');

        // 3ª + 5ª = promedio 4: puede jugar 4ª
        $this->assertNotNull($this->register($cat, $three, $five));
        // 3ª + 4ª = 3,5: no
        $other3 = $this->ofCategory('3ª', 'Otro');
        $this->assertRejected(fn () => $this->register($cat, $other3, $four), 'es de 3ª: para jugar 4ª necesita una pareja de 5ª o menor');
    }

    public function test_playing_up_is_allowed_and_players_without_category_are_not_restricted(): void
    {
        $cat = $this->category('3ª');
        // 5ª + 6ª juegan «hacia arriba» en 3ª
        $this->assertNotNull($this->register($cat, $this->ofCategory('5ª'), $this->ofCategory('6ª')));
        // Sin categoría vale lo mismo que la categoría del torneo
        $cat4 = $this->category('4ª');
        $this->assertNotNull($this->register($cat4, $this->ofCategory(null), $this->ofCategory('4ª')));
        // Categoría del torneo sin número: sin restricción
        $open = $this->category('Abierta');
        $this->assertNotNull($this->register($open, $this->ofCategory('1ª'), $this->ofCategory('1ª')));
    }

    public function test_each_mode_requires_every_player(): void
    {
        $this->setting('category_eligibility', 'each');
        $cat = $this->category('4ª');
        $this->assertRejected(fn () => $this->register($cat, $this->ofCategory('3ª', 'Tres'), $this->ofCategory('6ª')), 'cada integrante debe ser de 4ª o menor');
        $this->assertNotNull($this->register($cat, $this->ofCategory('4ª'), $this->ofCategory('5ª')));
    }

    public function test_off_mode_does_not_restrict(): void
    {
        $this->setting('category_eligibility', 'off');
        $cat = $this->category('5ª');
        $this->assertNotNull($this->register($cat, $this->ofCategory('1ª'), $this->ofCategory('2ª')));
    }

    public function test_individual_categories_check_each_player(): void
    {
        $cat = $this->category('4ª', CategoryFormat::Americano);
        $this->assertRejected(fn () => $this->register($cat, $this->ofCategory('3ª', 'Tres')), 'es de 3ª: no puede jugar 4ª');
        $this->assertNotNull($this->register($cat, $this->ofCategory('5ª')));
    }

    public function test_looking_for_partner_and_set_partner_are_checked(): void
    {
        $cat = $this->category('4ª');
        $three = $this->ofCategory('3ª', 'Tres');
        $reg = $this->register($cat, $three, null, true);
        $this->assertRejected(fn () => app(RegistrationService::class)->setPartner($reg, $this->ofCategory('4ª')), 'necesita una pareja de 5ª o menor');
        app(RegistrationService::class)->setPartner($reg->fresh(), $this->ofCategory('5ª'));
        $this->assertNotNull($reg->fresh()->player2_id);

        // Un 1ª no puede ni buscar pareja en 4ª: ni con un 6ª llega al promedio
        $this->assertRejected(fn () => $this->register($cat, $this->ofCategory('1ª', 'Uno'), null, true), 'no puede jugar 4ª');
    }

    public function test_pair_singles_skips_ineligible_pairs_and_warns(): void
    {
        $cat = $this->category('4ª');
        $twos = [$this->ofCategory('2ª', 'DosA'), $this->ofCategory('2ª', 'DosB')];
        $this->register($cat, $this->ofCategory('3ª', 'Tres'), null, true);
        $this->register($cat, $this->ofCategory('5ª', 'Cinco'), null, true);
        // Un 2ª necesitaría un 6ª para jugar 4ª: no hay, quedan sin pareja
        foreach ($twos as $t) {
            $this->register($cat, $t, null, true);
        }

        $svc = app(RegistrationService::class);
        $pairs = $svc->pairSingles($cat->fresh());
        $this->assertCount(1, $pairs);
        $this->assertNotEmpty($svc->skipped);
        $this->assertEmpty(array_diff($svc->skipped, array_map(fn ($u) => $u->name, $twos)));
    }

    // ── Bloqueo por títulos ─────────────────────────────────────────────

    public function test_two_titles_lock_the_player_in_that_level(): void
    {
        $cat = $this->category('4ª');
        $champ = $this->ofCategory('4ª', 'Campeón');
        $this->titles($champ, '4ª', 2);

        $this->assertRejected(fn () => $this->register($cat, $champ, $this->ofCategory('4ª')), 'ganó 2 torneos de 4ª: debe subir a 3ª o jugar con una pareja de 5ª o menor');
        // Compensa con una pareja de menor categoría
        $this->assertNotNull($this->register($cat, $champ, $this->ofCategory('5ª')));

        $locks = app(EligibilityService::class)->locks($this->club, $champ);
        $this->assertSame([['level' => 4, 'label' => '4ª', 'titles' => 2, 'promote_to' => '3ª']], $locks);
        $this->assertCount(1, app(RankingService::class)->promotionSuggestions($this->club));
    }

    public function test_one_title_does_not_lock_and_zero_disables_rule(): void
    {
        $cat = $this->category('4ª');
        $one = $this->ofCategory('4ª');
        $this->titles($one, '4ª', 1);
        $this->assertNotNull($this->register($cat, $one, $this->ofCategory('4ª')));

        $this->setting('titles_to_promote', 0);
        $many = $this->ofCategory('4ª');
        $this->titles($many, '4ª', 5);
        $this->assertNotNull($this->register($cat->fresh(), $many, $this->ofCategory('4ª')));
    }

    public function test_staff_can_unlock_or_promote_from_member_page(): void
    {
        Notification::fake();
        $cat = $this->category('4ª');
        $champ = $this->ofCategory('4ª', 'Campeón');
        $this->titles($champ, '4ª', 2);
        $base = "/c/{$this->club->slug}/admin/jugadores/{$champ->id}";

        $this->actingAs($this->owner)->get($base)->assertOk()
            ->assertInertia(fn ($p) => $p->where('member.locks.0.label', '4ª')->where('member.locks.0.titles', 2));

        $this->actingAs($this->owner)->post("$base/desbloquear", ['level' => 4])->assertRedirect();
        $this->assertNotNull($this->register($cat, $champ, $this->ofCategory('4ª')));

        $other = $this->ofCategory('4ª', 'Otro');
        $this->titles($other, '4ª', 2);
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/jugadores/{$other->id}/subir-categoria", ['level' => 4])->assertRedirect();
        $this->assertSame('3ª', $other->membershipIn($this->club)->category);
        Notification::assertSentTo($other, CategoryChangedNotification::class);
        $this->assertDatabaseHas('audit_logs', ['action' => 'member.category']);
    }

    public function test_staff_category_change_is_audited_and_notified(): void
    {
        Notification::fake();
        $p = $this->ofCategory('5ª');
        $p->update(['email' => 'jugador@example.com']);
        $this->actingAs($this->owner)->put("/c/{$this->club->slug}/admin/jugadores/{$p->id}", ['category' => '4ª'])->assertRedirect();
        $this->assertSame('4ª', ClubMembership::where('user_id', $p->id)->value('category'));
        Notification::assertSentTo($p, CategoryChangedNotification::class);
        $this->assertDatabaseHas('audit_logs', ['action' => 'member.category']);
    }

    // ── Ranking según tamaño ────────────────────────────────────────────

    public function test_ranking_scale_by_number_of_pairs(): void
    {
        $ranking = app(RankingService::class);
        $this->assertSame(40, $ranking->sizePercent($this->club, 2));
        $this->assertSame(40, $ranking->sizePercent($this->club, 5));
        $this->assertSame(70, $ranking->sizePercent($this->club, 6));
        $this->assertSame(70, $ranking->sizePercent($this->club, 11));
        $this->assertSame(100, $ranking->sizePercent($this->club, 12));
        $this->setting('ranking_size_scale', []);
        $this->assertSame(100, $ranking->sizePercent($this->club, 2));
    }

    public function test_champion_points_scaled_when_awarding(): void
    {
        $cat = $this->category('Abierta');
        $regs = [];
        for ($i = 0; $i < 4; $i++) {
            $regs[] = $this->register($cat, $this->player("A$i"), $this->player("B$i"));
        }
        $this->assertSame(['points' => 40, 'base' => 100, 'percent' => 40, 'teams' => 4, 'multiplier' => 100], app(RankingService::class)->championPoints($cat->fresh()));

        app(DrawService::class)->generate($cat->fresh());
        foreach ([1, 2] as $round) {
            foreach ($cat->matches()->where('round', $round)->where('status', '!=', 'bye')->get() as $m) {
                app(MatchResultService::class)->record($m->fresh(), [[6, 3], [6, 4]]);
            }
        }
        app(RankingService::class)->closeTournament($this->tournament->fresh());
        $final = $cat->matches()->where('round', 2)->first();
        $this->assertSame(40, (int) RankingPoint::where('user_id', $final->team1_player1_id)->sum('points'));
    }

    public function test_double_points_tournament_awards_twice_the_points(): void
    {
        $this->tournament->update(['ranking_multiplier' => 200]);
        $cat = $this->category('Abierta');
        for ($i = 0; $i < 4; $i++) {
            $this->register($cat, $this->player("A$i"), $this->player("B$i"));
        }
        $this->assertSame(80, app(RankingService::class)->championPoints($cat->fresh())['points']);

        app(DrawService::class)->generate($cat->fresh());
        foreach ([1, 2] as $round) {
            foreach ($cat->matches()->where('round', $round)->where('status', '!=', 'bye')->get() as $m) {
                app(MatchResultService::class)->record($m->fresh(), [[6, 3], [6, 4]]);
            }
        }
        app(RankingService::class)->closeTournament($this->tournament->fresh());
        $final = $cat->matches()->where('round', 2)->first();
        $this->assertSame(80, (int) RankingPoint::where('user_id', $final->team1_player1_id)->sum('points'));
    }

    public function test_ranking_page_defaults_to_player_category_and_shows_club_text(): void
    {
        $this->setting('ranking_description', 'Premios para los campeones 2027');
        $me = $this->ofCategory('4ª', 'Yo');
        foreach (['4ª', '5ª'] as $level) {
            RankingPoint::create(['club_id' => $this->club->id, 'user_id' => $me->id, 'tournament_id' => $this->tournament->id,
                'level' => $level, 'gender' => 'male', 'points' => 10, 'stage_reached' => 'champion', 'reason' => 'x',
                'awarded_on' => today(), 'expires_on' => today()->addYear()]);
        }
        $this->actingAs($me)->get("/c/{$this->club->slug}/ranking")
            ->assertInertia(fn ($p) => $p->where('level', '4ª')->where('description', 'Premios para los campeones 2027'));
        $this->actingAs($me)->get("/c/{$this->club->slug}/ranking?categoria=todas")->assertInertia(fn ($p) => $p->where('level', null));
    }

    public function test_participation_counts_events_per_player_in_the_year(): void
    {
        $a = $this->player('Ana');
        $b = $this->player('Bea');
        $this->register($this->category('4ª'), $a, $b);
        $this->register($this->category('5ª'), $a, $this->player('Cata')); // mismo evento: cuenta una vez
        $inter = Tournament::create(['club_id' => $this->club->id, 'name' => 'Interclub El Sol', 'type' => 'interclub', 'starts_on' => '2026-12-27',
            'status' => 'registration', 'awards_ranking' => false]);
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $inter->id, 'name' => '4ª', 'level' => '4ª',
            'format' => CategoryFormat::RoundRobin, 'capacity' => null, 'price' => 5000]);
        $this->register($cat, $a, $b);

        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/torneos/participacion?anio=2026")
            ->assertInertia(fn ($p) => $p->component('admin/tournaments/participation')
                ->where('rows.0.user_id', $a->id)->where('rows.0.total', 2)->where('rows.0.by_type.interclub', 1)
                ->where('rows.1.user_id', $b->id)->where('rows.1.total', 2)->where('rows.2.total', 1));
        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/torneos/participacion?anio=2026&tipo=interclub")
            ->assertInertia(fn ($p) => $p->has('rows', 2));
    }

    // ── Perfil público ─────────────────────────────────────────────────

    public function test_public_profile_shows_stats_for_club_players_only(): void
    {
        $cat = $this->category('Abierta');
        $me = $this->ofCategory('4ª', 'Yo');
        $mate = $this->player('Pareja');
        $this->register($cat, $me, $mate);
        $this->register($cat, $this->player('R1'), $this->player('R2'));
        app(DrawService::class)->generate($cat->fresh());
        $m = $cat->matches()->first();
        $mySide = in_array($me->id, $m->playerIds(1), true) ? 1 : 2;
        app(MatchResultService::class)->record($m->fresh(), $mySide === 1 ? [[6, 3], [6, 4]] : [[3, 6], [4, 6]]);

        $this->get("/c/{$this->club->slug}/jugadores/{$me->id}")->assertOk()
            ->assertInertia(fn ($p) => $p->component('club/player')
                ->where('player.category', '4ª')
                ->where('stats.played', 1)
                ->where('stats.won', 1)
                ->where('stats.win_rate', 100)
                ->where('stats.effectiveness', 63) // 12 de 19 juegos
                ->where('recent.0.result', 'won')
                ->where('recent.0.score', '6-3  6-4'));

        $stranger = User::create(['name' => 'Ajeno', 'email' => 'ajeno@example.com']);
        $this->get("/c/{$this->club->slug}/jugadores/{$stranger->id}")->assertNotFound();
        $otherClub = Club::create(['name' => 'Otro', 'slug' => 'otro-club']);
        $this->get("/c/{$otherClub->slug}/jugadores/{$me->id}")->assertNotFound();
    }

    // ── Foto y registro ─────────────────────────────────────────────────

    public function test_profile_photo_upload_and_removal(): void
    {
        Storage::fake('public');
        $p = $this->player('Con foto');
        $this->actingAs($p)->post('/settings/profile/photo', ['photo' => UploadedFile::fake()->image('yo.jpg', 400, 400)])->assertRedirect();
        $path = $p->fresh()->photo_path;
        $this->assertNotNull($path);
        Storage::disk('public')->assertExists($path);

        $this->actingAs($p)->post('/settings/profile/photo', ['photo' => UploadedFile::fake()->create('doc.pdf', 10, 'application/pdf')])
            ->assertSessionHasErrors('photo');
        $this->actingAs($p)->post('/settings/profile/photo', ['photo' => UploadedFile::fake()->image('grande.jpg')->size(5000)])
            ->assertSessionHasErrors('photo');

        $this->actingAs($p)->delete('/settings/profile/photo')->assertRedirect();
        $this->assertNull($p->fresh()->photo_path);
        Storage::disk('public')->assertMissing($path);
    }

    public function test_staff_can_upload_a_photo_and_the_panel_shows_it(): void
    {
        Storage::fake('public');
        $this->actingAs($this->owner)->post('/settings/profile/photo', ['photo' => UploadedFile::fake()->image('yo.jpg', 600, 600)])->assertSessionHas('success');
        $url = $this->owner->fresh()->photoUrl();
        $this->assertNotNull($url);
        $this->get("/c/{$this->club->slug}/admin/jugadores")->assertInertia(fn ($p) => $p->where('auth.user.photo', $url)
            ->where('members.data', fn ($rows) => collect($rows)->firstWhere('id', $this->owner->id)['photo'] === $url));
    }

    public function test_register_with_category_from_club_site(): void
    {
        $this->get("/register?club={$this->club->slug}")->assertOk()
            ->assertInertia(fn ($p) => $p->where('ask_category', true)->where('category_options.3', '4ª'));

        $this->post('/register', [
            'name' => 'Nueva Jugadora', 'email' => 'nueva@example.com', 'phone' => '+56 9 1234 5678', 'password' => 'clave-segura-123',
            'password_confirmation' => 'clave-segura-123', 'club' => $this->club->slug, 'category' => '5ª',
        ])->assertRedirect();
        $u = User::where('email', 'nueva@example.com')->first();
        $this->assertSame('5ª', $u->membershipIn($this->club)->category);

        // Con el ajuste apagado no se pide ni se guarda
        $this->setting('ask_player_category', false);
        auth()->logout();
        $this->post('/register', [
            'name' => 'Otra', 'email' => 'otra@example.com', 'phone' => '+56 9 1234 5678', 'password' => 'clave-segura-123',
            'password_confirmation' => 'clave-segura-123', 'club' => $this->club->slug, 'category' => '3ª',
        ]);
        $this->assertNull(User::where('email', 'otra@example.com')->first()->membershipIn($this->club)->category);
    }

    public function test_first_public_registration_declares_category_and_is_checked(): void
    {
        $cat = $this->category('4ª');
        $this->tournament->update(['is_public' => true]);
        $me = $this->player('Yo');
        $me->forceFill(['email_verified_at' => now()])->save();

        $this->actingAs($me)->get("/c/{$this->club->slug}/torneos/{$this->tournament->slug}")
            ->assertInertia(fn ($p) => $p->where('ask_category', true));

        // Declara 3ª y busca pareja en 4ª: sigue siendo posible (con un 5ª o menor)
        $this->actingAs($me)->post("/c/{$this->club->slug}/torneos/{$this->tournament->slug}/inscribirme", [
            'category_id' => $cat->id, 'looking_for_partner' => true, 'player_category' => '3ª',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame('3ª', $me->fresh()->membershipIn($this->club)->category);
    }

    // ── Escalas por club (p. ej. Damas A–D) ─────────────────────────────

    protected function splitScales(): void
    {
        $this->setting('category_scales', [
            ['name' => 'Varones', 'gender' => 'male', 'levels' => ['1ª', '2ª', '3ª', '4ª', '5ª', '6ª']],
            ['name' => 'Damas', 'gender' => 'female', 'levels' => ['Damas A', 'Damas B', 'Damas C', 'Damas D']],
        ]);
    }

    public function test_club_scales_translate_names_to_positions(): void
    {
        $this->splitScales();
        $this->assertSame(['1ª', '2ª', '3ª', '4ª', '5ª', '6ª', 'Damas A', 'Damas B', 'Damas C', 'Damas D'], PlayerCategory::options($this->club));
        $this->assertSame(102, PlayerCategory::number('Damas B', $this->club));
        $this->assertSame(102, PlayerCategory::number('damas b', $this->club));
        $this->assertSame(4, PlayerCategory::number('4ª', $this->club));
        $this->assertSame('Damas A', PlayerCategory::label(101, $this->club));
        $this->assertSame(104, PlayerCategory::lowest(102, $this->club));
        $this->assertNull(PlayerCategory::number('Libre', $this->club));
    }

    public function test_damas_scale_applies_average_rule_and_titles(): void
    {
        $this->splitScales();
        $cat = TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => 'Damas C', 'level' => 'Damas C',
            'gender' => 'female', 'format' => CategoryFormat::Knockout, 'capacity' => 32, 'price' => 0,
        ]);
        $female = function (string $cat, string $name) {
            $u = $this->ofCategory($cat, $name);
            $u->forceFill(['gender' => 'female'])->save();

            return $u->fresh();
        };
        // Damas B + Damas D = promedio C: puede
        $this->assertNotNull($this->register($cat, $female('Damas B', 'B'), $female('Damas D', 'D')));
        // Damas B + Damas C: no, y el mensaje habla en Damas
        $this->assertRejected(fn () => $this->register($cat, $female('Damas B', 'B2'), $female('Damas C', 'C2')),
            'es de Damas B: para jugar Damas C necesita una pareja de Damas D o menor');

        // Ascenso dentro de la escala: dos títulos de Damas C → debe subir a Damas B
        $champ = $female('Damas C', 'Campeona');
        $this->titles($champ, 'Damas C', 2);
        $locks = app(EligibilityService::class)->locks($this->club, $champ);
        $this->assertSame('Damas C', $locks[0]['label']);
        $this->assertSame('Damas B', $locks[0]['promote_to']);
        $target = app(PlayerCategoryService::class)->promote($champ->membershipIn($this->club), $locks[0]['level']);
        $this->assertSame('Damas B', $target);
    }

    public function test_category_from_another_scale_does_not_restrict(): void
    {
        $this->splitScales();
        $cat = $this->category('4ª');
        // Una «Damas A» en una categoría numérica abierta a ambas ramas no se compara con 4ª.
        $this->assertNotNull($this->register($cat, $this->ofCategory('Damas A', 'DA'), $this->ofCategory('4ª', 'C4')));
    }

    public function test_women_play_men_categories_by_equivalence_and_men_never_play_damas(): void
    {
        $this->splitScales();
        $make = fn (string $level, string $gender) => TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => $level, 'level' => $level,
            'gender' => $gender, 'format' => CategoryFormat::Knockout, 'capacity' => 32, 'price' => 0,
        ]);
        [$quinta, $sexta, $damasC] = [$make('5ª', 'male'), $make('6ª', 'male'), $make('Damas C', 'female')];
        $svc = app(EligibilityService::class);

        // Damas B = 5ª, tenga o no el género en su ficha: juega 5ª, no 6ª.
        $b = $this->ofCategory('DAMAS B', 'Bea');
        foreach ([null, 'female'] as $gender) {
            $b->forceFill(['gender' => $gender])->save();
            $this->assertNull($svc->check($quinta, $b, $this->ofCategory('5ª')));
            $this->assertStringContainsString('es de DAMAS B (equivale a 5ª)', $svc->check($sexta, $b, $this->ofCategory('6ª')));
        }
        $this->assertNotNull($this->register($quinta, $b, $this->ofCategory('5ª')));
        $this->assertRejected(fn () => $this->register($sexta, $b, $this->ofCategory('6ª')), 'no puede jugar 6ª');
        $this->assertNull($svc->check($sexta, $this->ofCategory('Damas D'), $this->ofCategory('Damas C')));

        // Un varón no entra a damas aunque su ficha no diga el género.
        $this->assertRejected(fn () => $this->register($damasC, $this->ofCategory('6ª', 'Hombre'), $this->ofCategory('Damas D')), 'no cumple el género');

        // El club puede dejar de compararlas.
        $this->setting('women_top_equals', 0);
        $this->assertNotNull($svc->check($quinta->fresh(), $b->fresh(), $this->ofCategory('5ª')));

        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/torneos/{$this->tournament->slug}")
            ->assertInertia(fn ($p) => $p->where("player_categories.{$b->id}", 'DAMAS B'));
    }

    public function test_mixed_category_limits_men_and_women_levels(): void
    {
        $this->splitScales();
        $url = "/c/{$this->club->slug}/admin/torneos/{$this->tournament->slug}/categorias";
        $data = ['name' => 'Mixto C', 'gender' => 'mixed', 'format' => 'knockout', 'price' => 0];
        $this->actingAs($this->owner)->post($url, $data + ['mixed_levels' => ['men' => ['Inventada'], 'women' => []]])->assertSessionHasErrors();
        $this->post($url, $data + ['mixed_levels' => ['men' => ['4ª', '5ª'], 'women' => ['Damas C']]])->assertSessionHasNoErrors();
        $cat = TournamentCategory::where('name', 'Mixto C')->firstOrFail();
        $this->assertSame(['men' => ['4ª', '5ª'], 'women' => ['Damas C']], $cat->mixed_levels);

        $this->assertNotNull($this->register($cat, $this->ofCategory('4TA'), $this->ofCategory('DAMAS C')));
        $this->assertRejected(fn () => $this->register($cat, $this->ofCategory('3ª'), $this->ofCategory('Damas C')), 'los hombres deben ser de 4ª, 5ª');
        $this->assertRejected(fn () => $this->register($cat, $this->ofCategory('5ª'), $this->ofCategory('Damas A')), 'las mujeres deben ser de Damas C');
        $this->assertRejected(fn () => $this->register($cat, $this->ofCategory('5ª'), $this->ofCategory('4ª')), 'un hombre y una mujer');

        // Un lado sin marcar = todas; y si deja de ser mixto, se borran.
        $put = "/c/{$this->club->slug}/admin/categorias/{$cat->id}";
        $this->put($put, $data + ['mixed_levels' => ['men' => ['4ª'], 'women' => []]])->assertSessionHasNoErrors();
        $this->assertNull(app(EligibilityService::class)->check($cat->fresh(), $this->ofCategory('4ª'), $this->ofCategory('Damas A')));
        $this->put($put, array_merge($data, ['gender' => 'open', 'mixed_levels' => ['men' => ['4ª'], 'women' => []]]))->assertSessionHasNoErrors();
        $this->assertNull($cat->fresh()->mixed_levels);
    }

    public function test_club_settings_save_category_scales(): void
    {
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/club", [
            'name' => $this->club->name,
            'settings' => ['category_scales' => json_encode([
                ['name' => 'Varones', 'gender' => 'male', 'levels' => ['1ª', '2ª']],
                ['name' => 'Damas', 'gender' => 'female', 'levels' => ['Damas A', ' Damas B ']],
            ])],
        ])->assertSessionHasNoErrors();
        $this->assertSame(['1ª', '2ª', 'Damas A', 'Damas B'], PlayerCategory::options($this->club->fresh()));

        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/club", [
            'name' => $this->club->name,
            'settings' => ['category_scales' => json_encode([['name' => 'X', 'gender' => 'any', 'levels' => ['A', 'a']]])],
        ])->assertSessionHasErrors('settings.category_scales');
    }

    public function test_registration_offers_club_category_groups(): void
    {
        $this->splitScales();
        $this->get(route('register', ['club' => $this->club->slug]))->assertInertia(fn ($p) => $p
            ->where('category_groups.1.name', 'Damas')
            ->where('category_groups.1.levels.0', 'Damas A'));

        $this->post(route('register'), [
            'name' => 'Rafaela', 'email' => 'rafa@example.com', 'phone' => '+56 9 1234 5678', 'password' => 'clave-segura-1', 'password_confirmation' => 'clave-segura-1',
            'club' => $this->club->slug, 'category' => 'Damas B',
        ])->assertRedirect();
        $this->assertSame('Damas B', User::where('email', 'rafa@example.com')->first()->membershipIn($this->club)->category);
    }
}
