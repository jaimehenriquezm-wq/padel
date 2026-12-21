<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Enums\MatchStatus;
use App\Enums\SanctionReason;
use App\Enums\SanctionType;
use App\Enums\StageReached;
use App\Exceptions\BusinessRuleException;
use App\Models\CourtBlock;
use App\Models\RankingPoint;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\RegistrationNotification;
use App\Services\PaymentService;
use App\Services\RankingService;
use App\Services\SanctionService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Services\Tournament\StandingsService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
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
        // 6 parejas: 70 % de los 100 puntos del campeón (escala por tamaño por defecto).
        $this->assertSame(70, (int) RankingPoint::where('user_id', $final->team1_player1_id)->sum('points'));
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
        $this->assertSame(6, CourtBlock::where('tournament_id', $this->tournament->id)->count());
    }

    // ── Correcciones de la auditoría ──────────────────────────────────

    protected function url(string $path): string
    {
        return '/c/'.$this->club->slug.$path;
    }

    /** Juega todos los partidos disponibles hasta que no quede ninguno jugable (gana siempre el equipo 1). */
    protected function playAll(TournamentCategory $cat): void
    {
        for ($i = 0; $i < 20; $i++) {
            $playable = $cat->matches()->whereIn('status', ['pending', 'scheduled'])->get()
                ->filter(fn ($m) => $m->playerIds(1) && $m->playerIds(2));
            if ($playable->isEmpty()) {
                return;
            }
            $playable->each(fn ($m) => $this->win($m));
        }
    }

    public function test_consolation_with_13_pairs_can_be_finished(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['has_consolation' => true]);
        $this->pairs($cat, 13);
        app(DrawService::class)->generate($cat);
        $this->playAll($cat);

        $open = $cat->matches()->whereNotIn('status', ['finished', 'walkover', 'retired', 'bye'])->count();
        $this->assertSame(0, $open, 'Quedaron partidos sin poder jugarse');
        $consFinal = $cat->matches()->where('stage', 'consolation')->orderByDesc('round')->first();
        $this->assertSame(MatchStatus::Finished, $consFinal->status);
    }

    public function test_scheduling_respects_bracket_order_and_skips_in_play(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['has_consolation' => true]);
        $this->pairs($cat, 8);
        app(DrawService::class)->generate($cat);
        $first = $cat->matches()->where('stage', 'knockout')->where('round', 1)->orderBy('position')->first();
        app(MatchResultService::class)->live($first, [[2, 1]]);

        app(SchedulingService::class)->schedule($this->tournament, array_map(fn ($c) => $c->id, $this->courts), '2026-12-20', '09:00', '18:00', 60, 30);

        $this->assertSame(MatchStatus::InPlay, $first->fresh()->status);
        $this->assertNull($first->fresh()->scheduled_at);
        $matches = $cat->matches()->get()->keyBy('id');
        foreach ($matches as $m) {
            if (! $m->scheduled_at) {
                continue;
            }
            foreach ($matches->filter(fn ($f) => $f->next_match_id === $m->id || $f->loser_next_match_id === $m->id) as $f) {
                if ($f->scheduled_at) {
                    $this->assertTrue($m->scheduled_at->gte($f->scheduled_at->copy()->addMinutes(90)), "Partido {$m->id} antes de su origen {$f->id}");
                }
            }
        }
        // los que dependen del partido en juego (sin horario) no se programan
        $this->assertNull($matches[$first->next_match_id]->scheduled_at);
    }

    public function test_scheduling_ignores_categories_of_other_tournaments(): void
    {
        $other = Tournament::create(['club_id' => $this->club->id, 'name' => 'Otro', 'starts_on' => '2026-12-20', 'status' => 'registration']);
        $foreign = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $other->id, 'name' => 'X', 'format' => CategoryFormat::Knockout, 'capacity' => 8]);
        $this->pairs($foreign, 2);
        app(DrawService::class)->generate($foreign);
        $own = $this->category(CategoryFormat::Knockout);
        $this->pairs($own, 2);
        app(DrawService::class)->generate($own);

        $r = app(SchedulingService::class)->schedule($this->tournament, [$this->courts[0]->id], '2026-12-20', '09:00', '12:00', 60, 0, [$foreign->id, $own->id]);
        $this->assertSame(1, $r['scheduled']);
        $this->assertNull($foreign->matches()->first()->scheduled_at);
    }

    public function test_live_score_is_rejected_on_finished_match(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        $a = $cat->matches()->where('round', 1)->first();
        $this->win($a);
        $this->assertThrows(fn () => app(MatchResultService::class)->live($a->fresh(), [[6, 3], [5, 4]]), BusinessRuleException::class, 'terminó');
        $this->assertSame(MatchStatus::Finished, $a->fresh()->status);
    }

    public function test_mexicano_skips_withdrawn_players(): void
    {
        $cat = $this->category(CategoryFormat::Mexicano);
        $svc = app(RegistrationService::class);
        $regs = [];
        for ($i = 0; $i < 9; $i++) {
            $regs[] = $svc->register($cat, $this->player("M$i"));
        }
        app(DrawService::class)->generate($cat);
        foreach ($cat->matches()->get() as $m) {
            app(MatchResultService::class)->record($m->fresh(), [[14, 10]]);
        }
        $gone = $cat->matches()->first()->team1_player1_id;
        $svc->withdraw(collect($regs)->firstWhere('player1_id', $gone)->fresh(), 'lesión');
        app(DrawService::class)->nextMexicanoRound($cat->fresh());
        $this->assertNotContains($gone, $cat->matches()->where('round', 2)->get()->flatMap->allPlayerIds()->all());
        $this->assertSame(2, $cat->matches()->where('round', 2)->count());
    }

    public function test_finishing_only_through_close_and_reopening_revokes_points(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 2);
        app(DrawService::class)->generate($cat);
        $this->playAll($cat);
        $slug = $this->tournament->slug;
        $base = ['name' => 'Torneo de Verano', 'type' => 'tournament', 'starts_on' => '2026-12-20', 'is_public' => true, 'awards_ranking' => true];

        $this->actingAs($this->owner)->put($this->url("/admin/torneos/$slug"), $base + ['status' => 'finished'])->assertSessionHas('error');
        $this->assertNotSame('finished', $this->tournament->fresh()->status->value);

        $this->post($this->url("/admin/torneos/$slug/cerrar"))->assertSessionHas('success');
        $this->assertGreaterThan(0, RankingPoint::where('tournament_id', $this->tournament->id)->count());

        // corregir un resultado con el torneo finalizado recalcula; «Recalcular puntos» también funciona
        $this->post($this->url("/admin/torneos/$slug/recalcular"))->assertSessionHas('success');
        $this->assertGreaterThan(0, RankingPoint::where('tournament_id', $this->tournament->id)->count());

        $this->put($this->url("/admin/torneos/$slug"), $base + ['status' => 'in_progress'])->assertSessionHas('success');
        $this->assertSame(0, RankingPoint::where('tournament_id', $this->tournament->id)->count());
    }

    public function test_drawing_one_category_keeps_others_open_online(): void
    {
        $drawn = $this->category(CategoryFormat::Knockout);
        $open = $this->category(CategoryFormat::Knockout, ['name' => '5ª', 'level' => '5ª']);
        $this->pairs($drawn, 2);
        app(DrawService::class)->generate($drawn);
        $this->assertSame('in_progress', $this->tournament->fresh()->status->value);
        $this->assertTrue($this->tournament->fresh()->registrationOpen());
        $this->assertTrue($open->fresh()->registrationOpen());
        $this->assertFalse($drawn->fresh()->registrationOpen());

        $svc = app(RegistrationService::class);
        $svc->register($open->fresh(), $this->player(), $this->player(), staff: false);
        $this->assertThrows(fn () => $svc->register($drawn->fresh(), $this->player(), $this->player(), staff: false), BusinessRuleException::class, 'sorteado');

        $this->get($this->url("/torneos/{$this->tournament->slug}"))->assertOk()
            ->assertInertia(fn ($p) => $p->where('categories.0.registration_open', false)->where('categories.1.registration_open', true));
    }

    public function test_withdrawal_after_draw_does_not_promote_waitlist_nor_score_it(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['capacity' => 2]);
        [$a, $b] = $this->pairs($cat, 2);
        $wait = app(RegistrationService::class)->register($cat, $this->player(), $this->player());
        $this->assertSame('waitlist', $wait->status->value);
        app(DrawService::class)->generate($cat);
        app(RegistrationService::class)->withdraw($a->fresh(), 'lesión');
        $this->assertSame('waitlist', $wait->fresh()->status->value);

        // aunque la suban a mano, no suma puntos porque no está en el cuadro
        $wait->update(['status' => 'confirmed']);
        $stages = app(RankingService::class)->stagesReached($cat->fresh());
        $this->assertArrayNotHasKey($wait->player1_id, $stages);
        $this->assertArrayHasKey($b->player1_id, $stages);
    }

    public function test_ranking_ignores_categories_never_drawn(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 4);
        $this->assertSame([], app(RankingService::class)->stagesReached($cat));
        $this->assertSame(0, app(RankingService::class)->closeTournament($this->tournament->fresh()));
    }

    public function test_knockout_can_be_reset_while_unplayed(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout, ['group_size' => 4, 'qualifiers_per_group' => 2, 'has_consolation' => true]);
        $this->pairs($cat, 8);
        app(DrawService::class)->generate($cat);
        $cat->matches()->where('stage', 'group')->get()->each(fn ($m) => $this->win($m));
        app(DrawService::class)->generateKnockoutFromGroups($cat);
        $this->assertGreaterThan(0, $cat->matches()->where('stage', 'knockout')->count());

        $this->actingAs($this->owner)->post($this->url("/admin/categorias/{$cat->id}/llave/borrar"))->assertSessionHas('success');
        $this->assertSame(0, $cat->matches()->whereIn('stage', ['knockout', 'consolation'])->count());
        $this->assertSame(12, $cat->matches()->where('stage', 'group')->count());

        app(DrawService::class)->generateKnockoutFromGroups($cat);
        $this->win($cat->matches()->where('stage', 'knockout')->where('round', 1)->first());
        $this->assertThrows(fn () => app(DrawService::class)->resetKnockout($cat), BusinessRuleException::class, 'resultados');
    }

    public function test_staff_registration_validates_payment_and_membership(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['price' => 20000]);
        $p1 = $this->player();
        $p2 = $this->player();
        $this->actingAs($this->owner)->post($this->url("/admin/categorias/{$cat->id}/inscripciones"), [
            'player1_id' => $p1->id, 'player2_id' => $p2->id, 'pay_amount' => 50000, 'pay_method' => 'cash',
        ])->assertSessionHasErrors('pay_amount');
        $this->assertSame(0, $cat->registrations()->count());

        $outsider = User::create(['name' => 'Ajeno', 'email' => 'ajeno@example.com']);
        $this->post($this->url("/admin/categorias/{$cat->id}/inscripciones"), ['player1_id' => $p1->id, 'player2_id' => $outsider->id])
            ->assertSessionHas('error');
        $this->assertSame(0, $cat->registrations()->count());

        $this->post($this->url("/admin/categorias/{$cat->id}/inscripciones"), [
            'player1_id' => $p1->id, 'player2_id' => $p2->id, 'pay_amount' => 20000, 'pay_method' => 'cash',
        ])->assertSessionHas('success');
        $this->assertSame('confirmed', $cat->registrations()->first()->status->value);
    }

    public function test_sanction_only_cancels_registrations_not_yet_drawn(): void
    {
        $p = $this->player('Sancionado');
        $drawnCat = $this->category(CategoryFormat::Knockout);
        $inDraw = app(RegistrationService::class)->register($drawnCat, $p, $this->player());
        $this->pairs($drawnCat, 1);
        app(DrawService::class)->generate($drawnCat);
        $openCat = $this->category(CategoryFormat::Knockout, ['name' => '5ª']);
        $pending = app(RegistrationService::class)->register($openCat, $p, $this->player());

        $this->actingAs($this->owner)->post($this->url('/admin/sanciones'), [
            'user_id' => $p->id, 'type' => SanctionType::Temporary->value, 'scope' => 'all', 'reason' => SanctionReason::VerbalAggression->value,
            'description' => 'Prueba', 'days' => 10, 'cancel_bookings' => true,
        ])->assertSessionHas('success');
        $this->assertSame('withdrawn', $pending->fresh()->status->value);
        $this->assertSame('confirmed', $inDraw->fresh()->status->value);
    }

    public function test_category_with_only_withdrawn_registrations_can_be_deleted(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        [$a] = $this->pairs($cat, 1);
        app(RegistrationService::class)->withdraw($a);
        $this->actingAs($this->owner)->delete($this->url("/admin/categorias/{$cat->id}"))->assertSessionHas('success');
        $this->assertNull(TournamentCategory::find($cat->id));
    }

    public function test_partner_can_be_set_on_looking_for_partner_registration(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['gender' => 'female']);
        $svc = app(RegistrationService::class);
        $solo = $svc->register($cat, $this->player('Sola', 'female'), null, lookingForPartner: true);
        $alsoSolo = $svc->register($cat, $partner = $this->player('Otra', 'female'), null, lookingForPartner: true);

        $this->assertThrows(fn () => $svc->setPartner($solo, $this->player('Hombre', 'male')), BusinessRuleException::class, 'género');
        $this->actingAs($this->owner)->post($this->url("/admin/inscripciones/{$solo->id}/pareja"), ['player2_id' => $partner->id])->assertSessionHas('success');
        $this->assertSame($partner->id, $solo->fresh()->player2_id);
        $this->assertFalse($solo->fresh()->looking_for_partner);
        $this->assertNull(TournamentRegistration::find($alsoSolo->id));
    }

    public function test_player_self_registration_notifies_and_can_be_cancelled(): void
    {
        Notification::fake();
        $cat = $this->category(CategoryFormat::Knockout, ['capacity' => 1]);
        $me = $this->player('Yo');
        $me->forceFill(['email_verified_at' => now()])->save();
        $partner = $this->player('Pareja');
        $partner->update(['email' => 'pareja@example.com']);

        // Los dos deben tener cuenta propia: ni un correo sin registrar ni un jugador que nunca entró.
        foreach (['partner_email' => 'nadie@example.com', 'partner_id' => $partner->id] as $k => $v) {
            $this->actingAs($me)->post($this->url("/torneos/{$this->tournament->slug}/inscribirme"), ['category_id' => $cat->id, $k => $v])
                ->assertSessionHas('error');
        }
        $this->assertSame(0, $cat->registrations()->count());
        $this->assertDatabaseMissing('users', ['email' => 'nadie@example.com']);
        $partner->forceFill(['email_verified_at' => now()])->save();

        $this->actingAs($me)->post($this->url("/torneos/{$this->tournament->slug}/inscribirme"), [
            'category_id' => $cat->id, 'partner_email' => '  PAREJA@Example.com ',
        ])->assertSessionHas('success');
        $reg = $cat->registrations()->first();
        $this->assertSame($partner->id, $reg->player2_id);
        Notification::assertSentTo([$me, $partner], RegistrationNotification::class);

        // alguien más queda en lista de espera y lo ve en la página
        $other = $this->player('Espera');
        $other->forceFill(['email_verified_at' => now()])->save();
        $this->actingAs($other)->post($this->url("/torneos/{$this->tournament->slug}/inscribirme"), ['category_id' => $cat->id, 'looking_for_partner' => true]);
        $this->get($this->url("/torneos/{$this->tournament->slug}"))
            ->assertInertia(fn ($p) => $p->where('categories.0.my_registration.waitlist', true));

        $this->actingAs($me)->post($this->url("/torneos/{$this->tournament->slug}/inscripciones/{$reg->id}/cancelar"))->assertSessionHas('success');
        $this->assertSame('withdrawn', $reg->fresh()->status->value);
    }

    public function test_draft_or_private_tournament_hidden_from_public_but_previewable_by_staff(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 2);
        app(DrawService::class)->generate($cat);
        $this->tournament->update(['status' => 'draft']);
        $m = $cat->matches()->first();
        $slug = $this->tournament->slug;
        foreach (["/torneos/$slug", "/torneos/$slug/tv", "/torneos/$slug/partidos/{$m->id}"] as $path) {
            $this->get($this->url($path))->assertNotFound();
        }
        $this->tournament->update(['status' => 'in_progress', 'is_public' => false]);
        foreach (["/torneos/$slug", "/torneos/$slug/tv", "/torneos/$slug/partidos/{$m->id}"] as $path) {
            $this->actingAs($this->owner)->get($this->url($path))->assertOk();
        }
    }

    public function test_registration_payment_can_be_refunded_from_the_row(): void
    {
        $cat = $this->category(CategoryFormat::Knockout, ['price' => 10000]);
        [$reg] = $this->pairs($cat, 1);
        $payment = app(PaymentService::class)->register($reg, 10000, 'cash', $this->owner);
        $this->actingAs($this->owner)->post($this->url("/admin/inscripciones/{$reg->id}/pagos/{$payment->id}/reembolso"), ['reason' => 'Se retiró'])
            ->assertSessionHas('success');
        $this->assertSame(0, (int) $reg->fresh()->paid);
        $this->assertSame('refunded', $payment->fresh()->status->value);
    }
}
