<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentGroup;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Services\ReservationService;
use App\Services\Tournament\AvailabilityService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Services\Tournament\SuggestionService;
use App\Support\CurrentClub;
use App\Support\Present;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class TournamentSchedulingTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected Tournament $tournament;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
        // Sábado 19 y domingo 20 de diciembre de 2026.
        $this->tournament = Tournament::create([
            'club_id' => $this->club->id, 'name' => 'Torneo de Verano', 'starts_on' => '2026-12-19', 'ends_on' => '2026-12-20',
            'status' => 'registration',
        ]);
    }

    protected function category(CategoryFormat $format = CategoryFormat::RoundRobin, string $name = '4ª'): TournamentCategory
    {
        return TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => $name, 'level' => null,
            'format' => $format, 'capacity' => 32, 'price' => 0,
        ]);
    }

    /** @return list<TournamentRegistration> */
    protected function pairs(TournamentCategory $cat, int $n): array
    {
        $out = [];
        for ($i = 0; $i < $n; $i++) {
            $out[] = app(RegistrationService::class)->register($cat, $this->player("A$i"), $this->player("B$i"));
        }

        return $out;
    }

    protected function svc(): SchedulingService
    {
        return app(SchedulingService::class);
    }

    protected function plan(array $days, array $over = []): array
    {
        return $this->svc()->plan($this->tournament->fresh(), array_merge([
            'court_ids' => [$this->courts[0]->id], 'days' => $days, 'slot_minutes' => 60, 'rest_minutes' => 0, 'free_blocks' => [],
        ], $over));
    }

    protected function url(string $path): string
    {
        return '/c/'.$this->club->slug.$path;
    }

    protected function matchesOf(TournamentRegistration $reg)
    {
        return TournamentMatch::where(fn ($q) => $q->where('team1_registration_id', $reg->id)->orWhere('team2_registration_id', $reg->id))->get();
    }

    public function test_unavailability_is_described_and_respected(): void
    {
        $cat = $this->category();
        [$a] = $this->pairs($cat, 4);
        $a->update(['unavailability' => [['date' => '2026-12-19', 'from' => null, 'to' => null], ['date' => '2026-12-20', 'from' => null, 'to' => '12:00']]]);
        $this->assertSame('No puede: sáb 19 (todo el día), dom 20 antes de 12:00', app(AvailabilityService::class)->describe($a->fresh()->unavailability));

        app(DrawService::class)->generate($cat);
        $r = $this->plan([
            ['date' => '2026-12-19', 'from' => '09:00', 'to' => '15:00'],
            ['date' => '2026-12-20', 'from' => '09:00', 'to' => '18:00'],
        ]);
        $this->assertSame(6, $r['scheduled']);
        foreach ($this->matchesOf($a) as $m) {
            $this->assertSame('2026-12-20', $m->scheduled_at->toDateString());
            $this->assertGreaterThanOrEqual(12, $m->scheduled_at->hour);
        }
    }

    public function test_multi_day_and_free_blocks(): void
    {
        $cat = $this->category();
        $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        // Una cancha, 3 turnos por día, pero de 10 a 11 del sábado es un bloque libre para absorber atrasos.
        $r = $this->plan([
            ['date' => '2026-12-20', 'from' => '09:00', 'to' => '12:00'],
            ['date' => '2026-12-19', 'from' => '09:00', 'to' => '12:00'],
        ], ['free_blocks' => [['date' => '2026-12-19', 'from' => '10:00', 'to' => '11:00']]]);

        $this->assertSame(5, $r['scheduled']);
        $this->assertSame(1, $r['unscheduled']);
        $times = TournamentMatch::whereNotNull('scheduled_at')->orderBy('scheduled_at')->get()->map(fn ($m) => $m->scheduled_at->format('d H:i'))->all();
        $this->assertSame(['19 09:00', '19 11:00', '20 09:00', '20 10:00', '20 11:00'], $times);
        // Se guardan las opciones para prellenar el formulario y para pedir sugerencias después.
        $this->assertCount(2, $this->tournament->fresh()->schedule_options['days']);
        $this->assertCount(1, $this->tournament->fresh()->schedule_options['free_blocks']);
    }

    public function test_suggestions_ask_the_flexible_pair_and_outside_slot_and_apply(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        [$a, $b] = $this->pairs($cat, 2);
        $a->update(['unavailability' => [['date' => '2026-12-19', 'from' => null, 'to' => '12:00']]]);
        app(DrawService::class)->generate($cat);

        $r = $this->plan([['date' => '2026-12-19', 'from' => '09:00', 'to' => '12:00']]);
        $this->assertSame(0, $r['scheduled']);
        $this->assertCount(1, $r['unplaced']);
        $sugs = collect($r['unplaced'][0]['suggestions']);
        $ask = $sugs->firstWhere('type', 'ask');
        $this->assertNotNull($ask);
        $this->assertStringContainsString('Pídele a '.$a->fresh()->name(), $ask['text']);
        $this->assertStringContainsString('sáb 19 a las 09:00', $ask['text']);
        $outside = $sugs->firstWhere('type', 'outside');
        $this->assertNotNull($outside);
        $this->assertStringContainsString('fuera de las jornadas', $outside['text']);
        $this->assertGreaterThanOrEqual('2026-12-19 12:00', $outside['apply']['scheduled_at']);

        // Aplicar la sugerencia «pídele a…» programa el partido y deja constancia del acuerdo.
        $m = $cat->matches()->first();
        $this->actingAs($this->owner)->post($this->url("/admin/partidos/{$m->id}/sugerencia"), $ask['apply'])->assertSessionHas('success');
        $this->assertSame('2026-12-19 09:00', $m->fresh()->scheduled_at->format('Y-m-d H:i'));
        $this->assertTrue(AuditLog::where('action', 'match.scheduled_forced')->exists());

        // También se pueden pedir después, por partido (JSON).
        $m->fresh()->update(['scheduled_at' => null]);
        $this->getJson($this->url("/admin/partidos/{$m->id}/sugerencias"))->assertOk()->assertJsonPath('suggestions.0.type', 'ask');
    }

    public function test_swap_suggestion_moves_other_match_and_takes_its_slot(): void
    {
        $one = $this->category(CategoryFormat::Knockout, 'Primera');
        [$a] = $this->pairs($one, 2);
        $two = $this->category(CategoryFormat::Knockout, 'Segunda');
        $this->pairs($two, 2);
        // La pareja A sólo puede antes de las 10.
        $a->update(['unavailability' => [['date' => '2026-12-19', 'from' => '10:00', 'to' => null]]]);
        app(DrawService::class)->generate($one);
        app(DrawService::class)->generate($two);

        $this->plan([['date' => '2026-12-19', 'from' => '09:00', 'to' => '10:00']], ['category_ids' => [$two->id]]);
        $other = $two->matches()->first();
        $this->assertSame('09:00', $other->fresh()->scheduled_at->format('H:i'));

        $r = $this->plan([['date' => '2026-12-19', 'from' => '09:00', 'to' => '11:00']], ['category_ids' => [$one->id]]);
        $this->assertSame(0, $r['scheduled']);
        $swap = collect($r['unplaced'][0]['suggestions'])->firstWhere('type', 'swap');
        $this->assertNotNull($swap);
        $this->assertStringContainsString('este partido toma su turno', $swap['text']);

        $mine = $one->matches()->first();
        $this->actingAs($this->owner)->post($this->url("/admin/partidos/{$mine->id}/sugerencia"), $swap['apply'])->assertSessionHas('success');
        $this->assertSame('09:00', $mine->fresh()->scheduled_at->format('H:i'));
        $this->assertSame('10:00', $other->fresh()->scheduled_at->format('H:i'));
        $this->assertSame(2, CourtBlock::where('tournament_id', $this->tournament->id)->count());
    }

    public function test_manual_assignment_checks_player_clash_and_restrictions(): void
    {
        $cat = $this->category();
        [$a] = $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        [$m1, $m2] = $this->matchesOf($a)->values()->all();

        $this->svc()->assign($m1, $this->courts[0]->id, '2026-12-19 10:00', 60);
        $this->assertThrows(fn () => $this->svc()->assign($m2->fresh(), $this->courts[1]->id, '2026-12-19 10:30', 60),
            BusinessRuleException::class, 'ya juega a esa hora');

        $a->update(['unavailability' => [['date' => '2026-12-19', 'from' => '14:00', 'to' => '16:00']]]);
        $this->actingAs($this->owner)->post($this->url("/admin/partidos/{$m2->id}/horario"), ['court_id' => $this->courts[1]->id, 'scheduled_at' => '2026-12-19 15:00'])
            ->assertSessionHas('error', fn ($e) => str_contains($e, 'Lo acordé con la pareja') && str_contains($e, 'sáb 19 de 14:00 a 16:00'));
        $this->assertNull($m2->fresh()->scheduled_at);

        $this->post($this->url("/admin/partidos/{$m2->id}/horario"), ['court_id' => $this->courts[1]->id, 'scheduled_at' => '2026-12-19 15:00', 'force' => true])
            ->assertSessionHas('success');
        $this->assertSame('15:00', $m2->fresh()->scheduled_at->format('H:i'));
        $this->assertTrue(AuditLog::where('action', 'match.scheduled_forced')->where('auditable_id', $m2->id)->exists());
    }

    public function test_venue_courts_are_invisible_to_bookings_and_usable_in_the_tournament(): void
    {
        $this->actingAs($this->owner)->post($this->url("/admin/torneos/{$this->tournament->slug}/canchas"), ['name' => 'Cancha 1', 'venue' => 'Club Norte'])
            ->assertSessionHas('success');
        $venue = $this->tournament->venueCourts()->first();
        $this->assertNotNull($venue);
        $this->assertTrue($venue->isTemporary());

        // No existe para reservas, grilla, panel de canchas ni página pública.
        app(CurrentClub::class)->set($this->club);
        $this->assertFalse(Court::pluck('id')->contains($venue->id));
        $this->assertSame(3, $this->club->courts()->count());
        $this->get($this->url('/admin/reservas'))->assertInertia(fn ($p) => $p->where('courts', fn ($c) => collect($c)->doesntContain('id', $venue->id)));
        $this->get($this->url('/admin/canchas'))->assertInertia(fn ($p) => $p->where('courts', fn ($c) => collect($c)->doesntContain('id', $venue->id)));
        $this->get($this->url('/'))->assertInertia(fn ($p) => $p->where('courts', fn ($c) => collect($c)->doesntContain('id', $venue->id)));
        $this->assertThrows(fn () => app(ReservationService::class)->create($this->club, [
            'court_id' => $venue->id, 'starts_at' => '2026-12-15 10:00', 'minutes' => 90, 'guest_name' => 'Visita',
        ]), BusinessRuleException::class, 'no existe');

        $this->get($this->url("/admin/torneos/{$this->tournament->slug}"))->assertOk()
            ->assertInertia(fn ($p) => $p->has('venue_courts', 1)->where('courts.3.name', 'Cancha 1 · Club Norte'));

        // En el torneo sí: se programa sin bloquear la grilla y se muestra con su lugar.
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 4);
        app(DrawService::class)->generate($cat);
        $r = $this->plan([['date' => '2026-12-19', 'from' => '20:00', 'to' => '23:59']], ['court_ids' => [$venue->id]]);
        $this->assertGreaterThan(0, $r['scheduled']);
        $m = $cat->matches()->whereNotNull('scheduled_at')->first();
        $this->assertSame($venue->id, $m->court_id);
        $this->assertSame(0, CourtBlock::count());
        $this->assertSame('Cancha 1 · Club Norte', Present::match($m->fresh())['court']);
        $this->get($this->url("/torneos/{$this->tournament->slug}"))
            ->assertInertia(fn ($p) => $p->where('schedule.0.court', 'Cancha 1 · Club Norte'));

        // Dos partidos no pueden ir a la vez en la cancha temporal.
        $other = $cat->matches()->where('id', '!=', $m->id)->where('round', 1)->first();
        $other->update(['scheduled_at' => null, 'court_id' => null]);
        $this->assertThrows(fn () => $this->svc()->assign($other->fresh(), $venue->id, $m->scheduled_at->format('Y-m-d H:i'), 60),
            BusinessRuleException::class, 'ya tiene otro partido');

        // No se quita mientras tenga partidos.
        $this->actingAs($this->owner)->delete($this->url("/admin/torneos/{$this->tournament->slug}/canchas/{$venue->id}"))->assertSessionHas('error');
        TournamentMatch::where('court_id', $venue->id)->update(['court_id' => null, 'scheduled_at' => null]);
        $this->delete($this->url("/admin/torneos/{$this->tournament->slug}/canchas/{$venue->id}"))->assertSessionHas('success');
        $this->assertNull(Court::withoutGlobalScopes()->find($venue->id));
    }

    public function test_simple_restrictions_only_am_or_pm_and_locked_from_a_moment(): void
    {
        // Viernes 18 a domingo 20; bloqueadas desde el sábado 19 a mediodía.
        $this->tournament->update(['starts_on' => '2026-12-18', 'unavailability_until' => '2026-12-19 12:00']);
        $cat = $this->category(CategoryFormat::Knockout);
        $me = $this->player('Yo');
        $me->forceFill(['email_verified_at' => now()])->save();
        $slug = $this->tournament->slug;
        $am = fn (string $d) => ['date' => $d, 'from' => null, 'to' => '12:00'];
        $pm = fn (string $d) => ['date' => $d, 'from' => '12:00', 'to' => null];

        // Una inscripción con una restricción bloqueada no queda a medias.
        $this->actingAs($me)->post($this->url("/torneos/$slug/inscribirme"), [
            'category_id' => $cat->id, 'looking_for_partner' => true, 'unavailability' => [$am('2026-12-20')],
        ])->assertSessionHas('error');
        $this->assertSame(0, $cat->registrations()->count());

        $this->post($this->url("/torneos/$slug/inscribirme"), [
            'category_id' => $cat->id, 'looking_for_partner' => true, 'unavailability' => [$pm('2026-12-18'), $am('2026-12-19')],
        ])->assertSessionHas('success');
        $reg = $cat->registrations()->first();
        $this->assertSame([$pm('2026-12-18'), $am('2026-12-19')], $reg->unavailability);

        $put = fn (array $items) => $this->put($this->url("/torneos/$slug/inscripciones/{$reg->id}/restricciones"), ['unavailability' => $items]);
        $put([$pm('2026-12-19')])->assertSessionHas('error'); // después del bloqueo
        $put([$am('2026-12-18'), $pm('2026-12-18')])->assertSessionHas('error'); // una por día
        $put([['date' => '2026-12-18', 'from' => null, 'to' => null]])->assertSessionHas('error'); // ni todo el día
        $put([['date' => '2026-12-18', 'from' => '15:00', 'to' => '17:00']])->assertSessionHas('error'); // ni rangos
        $this->assertSame([$pm('2026-12-18'), $am('2026-12-19')], $reg->fresh()->unavailability);

        // El club sí puede acordar otra cosa, y el jugador la conserva al cambiar el resto.
        $agreed = ['date' => '2026-12-20', 'from' => null, 'to' => null];
        $this->actingAs($this->owner)->put($this->url("/admin/inscripciones/{$reg->id}/restricciones"), ['unavailability' => [$agreed]])->assertSessionHas('success');
        $this->actingAs($me);
        $put([$am('2026-12-18'), $agreed])->assertSessionHas('success');
        $this->assertSame([$am('2026-12-18'), $agreed], $reg->fresh()->unavailability);
    }

    public function test_player_sets_restrictions_on_registration_and_edits_until_scheduled(): void
    {
        $this->tournament->update(['unavailability_mode' => 'flexible']);
        $cat = $this->category(CategoryFormat::Knockout);
        $me = $this->player('Yo');
        $me->forceFill(['email_verified_at' => now()])->save();
        $partner = $this->player('Pareja');
        $partner->forceFill(['email_verified_at' => now()])->save();
        $slug = $this->tournament->slug;

        $this->actingAs($me)->post($this->url("/torneos/$slug/inscribirme"), [
            'category_id' => $cat->id, 'partner_email' => $partner->email,
            'unavailability' => [['date' => '2026-12-19', 'from' => null, 'to' => '12:00']],
        ])->assertSessionHas('success');
        $reg = $cat->registrations()->first();
        $this->assertSame([['date' => '2026-12-19', 'from' => null, 'to' => '12:00']], $reg->unavailability);

        // Un día fuera del torneo no vale.
        $this->put($this->url("/torneos/$slug/inscripciones/{$reg->id}/restricciones"), ['unavailability' => [['date' => '2026-12-25']]])
            ->assertSessionHas('error');
        $this->put($this->url("/torneos/$slug/inscripciones/{$reg->id}/restricciones"), ['unavailability' => [['date' => '2026-12-20']]])
            ->assertSessionHas('success');
        $this->assertSame('No puede: dom 20 (todo el día)', app(AvailabilityService::class)->describe($reg->fresh()->unavailability));
        $this->get($this->url("/torneos/$slug"))
            ->assertInertia(fn ($p) => $p->where('categories.0.my_registration.can_edit_unavailability', true));

        // Con partidos programados ya no lo cambia él; el personal sí.
        $this->pairs($cat, 1);
        app(DrawService::class)->generate($cat);
        $this->plan([['date' => '2026-12-19', 'from' => '09:00', 'to' => '12:00']]);
        $this->put($this->url("/torneos/$slug/inscripciones/{$reg->id}/restricciones"), ['unavailability' => []])
            ->assertSessionHas('error');
        $this->actingAs($this->owner)->put($this->url("/admin/inscripciones/{$reg->id}/restricciones"), ['unavailability' => []])
            ->assertSessionHas('success');
        $this->assertNull($reg->fresh()->unavailability);
        $this->assertTrue(AuditLog::where('action', 'registration.unavailability')->exists());
    }

    public function test_tournament_can_disable_restrictions(): void
    {
        $this->tournament->update(['allow_unavailability' => false]);
        $cat = $this->category(CategoryFormat::Knockout);
        $me = $this->player('Yo');
        $me->forceFill(['email_verified_at' => now()])->save();
        $this->actingAs($me)->post($this->url("/torneos/{$this->tournament->slug}/inscribirme"), [
            'category_id' => $cat->id, 'looking_for_partner' => true,
            'unavailability' => [['date' => '2026-12-19', 'from' => null, 'to' => null]],
        ])->assertSessionHas('success');
        $this->assertNull($cat->registrations()->first()->unavailability);
    }

    public function test_suggestion_service_returns_nothing_for_unrestricted_full_day(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 2);
        app(DrawService::class)->generate($cat);
        $board = $this->svc()->board($this->tournament->fresh(), [
            'court_ids' => [$this->courts[0]->id], 'days' => [['date' => '2026-12-19', 'from' => '09:00', 'to' => '10:00']], 'slot_minutes' => 60,
        ]);
        $sugs = app(SuggestionService::class)->forMatch($board, $cat->matches()->first());
        // Sin restricciones no hay «pídele a…», pero sí turnos fuera de la jornada.
        $this->assertNull(collect($sugs)->firstWhere('type', 'ask'));
        $this->assertNotNull(collect($sugs)->firstWhere('type', 'outside'));
    }

    public function test_schedule_route_accepts_days_and_reports_unplaced_matches(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        [$a] = $this->pairs($cat, 2);
        $a->update(['unavailability' => [['date' => '2026-12-19', 'from' => null, 'to' => null]]]);
        app(DrawService::class)->generate($cat);
        $slug = $this->tournament->slug;

        $this->actingAs($this->owner)->post($this->url("/admin/torneos/$slug/programar"), [
            'court_ids' => [$this->courts[0]->id], 'slot_minutes' => 60, 'rest_minutes' => 0, 'category_ids' => [$cat->id],
            'days' => [['date' => '2026-12-19', 'from' => '09:00', 'to' => '12:00']],
            'free_blocks' => [['date' => '2026-12-19', 'from' => '10:00', 'to' => '11:00']],
        ])->assertSessionHas('success', fn ($m) => str_contains($m, 'Partidos sin horario'))->assertSessionHas('schedule_report');

        $this->get($this->url("/admin/torneos/$slug"))->assertOk()
            ->assertInertia(fn ($p) => $p->where('schedule_options.free_blocks.0.from', '10:00')->where('schedule_options.days.0.date', '2026-12-19'));

        $this->post($this->url("/admin/torneos/$slug/programar"), ['court_ids' => [$this->courts[0]->id], 'slot_minutes' => 60, 'days' => []])
            ->assertSessionHasErrors('days');
    }

    public function test_groups_deadline_simulation_summary_and_sheet(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout);
        $this->pairs($cat, 6); // 2 grupos de 3: 6 partidos de grupo
        app(DrawService::class)->generate($cat);
        $days = [['date' => '2026-12-19', 'from' => '09:00', 'to' => '22:00'], ['date' => '2026-12-20', 'from' => '09:00', 'to' => '22:00']];

        // Simular no guarda nada: con tope el sábado a las 12:00 y una cancha caben 3 partidos (9, 10 y 11).
        $sim = $this->svc()->simulate($this->tournament->fresh(), [
            'court_ids' => [$this->courts[0]->id], 'days' => $days, 'slot_minutes' => 60, 'groups_until' => '2026-12-19 12:00',
        ]);
        $this->assertSame(3, $sim['scheduled']);
        $this->assertSame(3, $sim['unscheduled']);
        $this->assertSame('sáb 19 12:00', $sim['summary']['groups_end']);
        $this->assertSame(3, $sim['summary']['unscheduled_groups']);
        $this->assertSame(0, TournamentMatch::whereNotNull('scheduled_at')->count());
        $this->assertSame(0, CourtBlock::count());

        // Programar de verdad respeta el tope; la planilla lo resume.
        $this->plan($days, ['groups_until' => '2026-12-19 12:00']);
        $this->assertSame(3, TournamentMatch::whereNotNull('scheduled_at')->count());
        $sum = $this->svc()->summary($this->tournament->fresh());
        $this->assertSame([['date' => '2026-12-19', 'label' => 'sáb 19', 'count' => 3, 'from' => '09:00', 'to' => '12:00', 'groups' => 3, 'knockout' => 0]], $sum['days']);
        $this->assertSame('2026-12-19 12:00', $this->svc()->options($this->tournament->fresh())['groups_until']);

        $csv = $this->actingAs($this->owner)->get($this->url("/admin/torneos/{$this->tournament->slug}/programacion.csv"))->assertOk()->getContent();
        $this->assertStringContainsString('Día;Hora;Cancha', $csv);
        $this->assertStringContainsString('Sin horario', $csv);
    }

    public function test_restriction_report_flags_impossible_group_matches_and_swap_moves_pairs(): void
    {
        $cat = $this->category(CategoryFormat::GroupsKnockout);
        $regs = $this->pairs($cat, 6);
        app(DrawService::class)->generate($cat);
        $this->tournament->update(['schedule_options' => ['court_ids' => [$this->courts[0]->id], 'slot_minutes' => 60,
            'days' => [['date' => '2026-12-19', 'from' => '09:00', 'to' => '12:00']]]]);
        $groupOf = fn ($reg) => TournamentGroup::whereHas('registrations', fn ($q) => $q->whereKey($reg->id))->first();
        $a = $regs[0];
        $mate = collect($regs)->first(fn ($r) => $r->id !== $a->id && $groupOf($r)->id === $groupOf($a)->id);
        $other = collect($regs)->first(fn ($r) => $groupOf($r)->id !== $groupOf($a)->id);
        // A no puede en la mañana del sábado y su compañero de grupo tampoco a las 9 y 10: sin horario posible entre ellos.
        $a->update(['unavailability' => [['date' => '2026-12-19', 'from' => null, 'to' => '12:00']]]);

        $report = $this->svc()->restrictionReport($this->tournament->fresh());
        $rows = collect($report[$cat->id])->firstWhere('group', $groupOf($a)->name);
        $this->assertSame($a->id, $rows['pairs'][0]['id']);
        $this->assertTrue(collect($rows['matches'])->contains(fn ($m) => $m['options'] === 0));

        // Cambio de grupo: A pasa al otro grupo y sus partidos los hereda la otra pareja.
        $this->actingAs($this->owner)->post($this->url("/admin/categorias/{$cat->id}/grupos/intercambiar"), ['a' => $a->id, 'b' => $other->id])
            ->assertSessionHas('success');
        $this->assertSame($groupOf($other->fresh())->id, $groupOf($mate)->id);
        $this->assertNotSame($groupOf($a->fresh())->id, $groupOf($mate)->id);
        $inMateGroup = TournamentMatch::where('tournament_group_id', $groupOf($mate)->id)->get();
        $this->assertFalse($inMateGroup->contains(fn ($m) => in_array($a->id, [$m->team1_registration_id, $m->team2_registration_id])));
        $this->assertSame(2, $inMateGroup->filter(fn ($m) => in_array($other->id, [$m->team1_registration_id, $m->team2_registration_id]))->count());

        // Mismo grupo: no procede.
        $this->actingAs($this->owner)->post($this->url("/admin/categorias/{$cat->id}/grupos/intercambiar"), ['a' => $other->id, 'b' => $mate->id])
            ->assertSessionHas('error');
    }
}
