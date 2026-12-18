<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\TournamentMatchesNotification;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Services\Tournament\TournamentAdminService;
use App\Services\Tournament\TournamentNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Correos a los jugadores (cuadro, horarios, próximo rival) y eliminar / duplicar torneos. */
class TournamentNotificationsTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected Tournament $tournament;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
        $this->tournament = Tournament::create([
            'club_id' => $this->club->id, 'name' => 'Torneo de Verano', 'slug' => 'torneo-de-verano',
            'starts_on' => '2026-12-19', 'ends_on' => '2026-12-20', 'status' => 'registration',
        ]);
    }

    protected function url(string $path): string
    {
        return "/c/{$this->club->slug}/admin{$path}";
    }

    protected function category(CategoryFormat $format = CategoryFormat::RoundRobin): TournamentCategory
    {
        return TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => '4ª', 'level' => null,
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

    public function test_draw_emails_every_player_with_rivals(): void
    {
        Notification::fake();
        $cat = $this->category();
        $regs = $this->pairs($cat, 3);

        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"))
            ->assertSessionHas('success', fn ($m) => str_contains($m, 'Se avisó por correo a 6 jugadores'));

        $p = $regs[0]->player1;
        Notification::assertSentTo($p, TournamentMatchesNotification::class, fn ($n) => $n->kind === TournamentMatchesNotification::DRAW);
        Notification::assertCount(6);

        $mail = (new TournamentMatchesNotification($this->tournament, TournamentMatchesNotification::DRAW))->toMail($p);
        $text = implode("\n", $mail->introLines);
        $this->assertStringContainsString($regs[1]->player1->name, $text.implode("\n", $mail->outroLines).collect($mail->introLines)->implode(''));
        $this->assertStringContainsString('juegas con '.$regs[0]->player2->name, $text);
        $this->assertStringContainsString('/torneos/torneo-de-verano', $mail->actionUrl);
    }

    public function test_schedule_emails_players_with_day_and_court(): void
    {
        $cat = $this->category();
        $regs = $this->pairs($cat, 3);
        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"));
        Notification::fake();

        $this->actingAs($this->owner)->post($this->url("/torneos/{$this->tournament->slug}/programar"), [
            'court_ids' => [$this->courts[0]->id], 'slot_minutes' => 60, 'rest_minutes' => 0,
            'days' => [['date' => '2026-12-19', 'from' => '09:00', 'to' => '18:00']],
        ])->assertSessionHas('success', fn ($m) => str_contains($m, 'Se avisó por correo'));

        Notification::assertSentTo($regs[0]->player1, TournamentMatchesNotification::class, fn ($n) => $n->kind === TournamentMatchesNotification::SCHEDULE);
        $lines = app(TournamentNotifier::class)->pendingFor($this->tournament, $regs[0]->player1);
        $this->assertCount(2, $lines);
        $this->assertStringContainsString('Sábado 19 de diciembre, ', $lines[0]['when']);
        $this->assertStringContainsString($this->courts[0]->name, $lines[0]['when']);
    }

    public function test_moving_a_match_emails_only_its_players(): void
    {
        $cat = $this->category();
        $regs = $this->pairs($cat, 3);
        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"));
        $match = TournamentMatch::where('tournament_category_id', $cat->id)->first();
        Notification::fake();

        $this->actingAs($this->owner)->post($this->url("/partidos/{$match->id}/horario"), [
            'court_id' => $this->courts[1]->id, 'scheduled_at' => '2026-12-19 10:00',
        ])->assertSessionHas('success');

        Notification::assertCount(4);
        $outside = collect($regs)->flatMap(fn ($r) => $r->playerIds())->diff($match->allPlayerIds())->first();
        Notification::assertNotSentTo(User::find($outside), TournamentMatchesNotification::class);
    }

    public function test_knockout_result_emails_when_next_rival_is_known(): void
    {
        $cat = $this->category(CategoryFormat::Knockout);
        $this->pairs($cat, 4);
        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"));
        [$semi1, $semi2] = TournamentMatch::where('tournament_category_id', $cat->id)->where('round', 1)->orderBy('position')->get()->all();
        Notification::fake();

        $this->actingAs($this->owner)->post($this->url("/partidos/{$semi1->id}/resultado"), ['sets' => [[6, 2], [6, 3]], 'status' => 'finished']);
        Notification::assertNothingSent(); // aún no se sabe el rival de la final

        $this->actingAs($this->owner)->post($this->url("/partidos/{$semi2->id}/resultado"), ['sets' => [[6, 2], [6, 3]], 'status' => 'finished']);
        Notification::assertCount(4); // los cuatro finalistas
    }

    public function test_players_without_email_are_skipped(): void
    {
        Notification::fake();
        $cat = $this->category();
        $regs = $this->pairs($cat, 3);
        $regs[0]->player1->forceFill(['email' => null])->save();

        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"));

        Notification::assertCount(5);
    }

    public function test_delete_removes_everything_and_asks_for_refund_first(): void
    {
        $cat = $this->category();
        $regs = $this->pairs($cat, 3);
        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"));
        $venue = app(SchedulingService::class)->addVenueCourt($this->tournament, 'Cancha Norte', 'Club Los Pinos');
        Payment::create(['club_id' => $this->club->id, 'payable_type' => $regs[0]->getMorphClass(), 'payable_id' => $regs[0]->id,
            'amount' => 10000, 'method' => 'cash', 'paid_at' => now(), 'user_id' => $regs[0]->player1_id]);

        $this->actingAs($this->owner)->delete($this->url("/torneos/{$this->tournament->slug}"))
            ->assertSessionHas('error', fn ($m) => str_contains($m, 'Reembolsa'));
        $this->assertModelExists($this->tournament);

        Payment::query()->update(['status' => 'refunded']);
        $this->actingAs($this->owner)->delete($this->url("/torneos/{$this->tournament->slug}"))
            ->assertRedirect()->assertSessionHas('success');

        $this->assertModelMissing($this->tournament);
        $this->assertSame(0, TournamentCategory::withoutGlobalScopes()->count());
        $this->assertSame(0, TournamentRegistration::withoutGlobalScopes()->count());
        $this->assertSame(0, TournamentMatch::withoutGlobalScopes()->count());
        $this->assertSame(0, CourtBlock::withoutGlobalScopes()->where('tournament_id', $this->tournament->id)->count());
        $this->assertNull(Court::withoutGlobalScopes()->find($venue->id));
        $this->assertSame(0, Payment::withoutGlobalScopes()->count());
    }

    public function test_duplicate_copies_data_and_categories_as_draft(): void
    {
        $this->tournament->update(['venue' => 'Club Los Pinos', 'payment_info' => 'Transferencia']);
        $cat = $this->category(CategoryFormat::GroupsKnockout);
        $this->pairs($cat, 3);

        $this->actingAs($this->owner)->post($this->url("/torneos/{$this->tournament->slug}/duplicar"))->assertRedirect();

        $copy = Tournament::where('id', '!=', $this->tournament->id)->sole();
        $this->assertSame('Torneo de Verano (copia)', $copy->name);
        $this->assertSame('draft', $copy->status->value);
        $this->assertNotSame($this->tournament->slug, $copy->slug);
        $this->assertSame('Club Los Pinos', $copy->venue);
        $c = TournamentCategory::where('tournament_id', $copy->id)->sole();
        $this->assertSame(CategoryFormat::GroupsKnockout, $c->format);
        $this->assertSame(0, TournamentRegistration::where('tournament_category_id', $c->id)->count());
    }

    public function test_delete_service_rejects_paid_tournament(): void
    {
        $cat = $this->category();
        [$reg] = $this->pairs($cat, 1);
        Payment::create(['club_id' => $this->club->id, 'payable_type' => $reg->getMorphClass(), 'payable_id' => $reg->id,
            'amount' => 5000, 'method' => 'cash', 'paid_at' => now()]);

        $this->expectException(BusinessRuleException::class);
        app(TournamentAdminService::class)->delete($this->tournament);
    }

    public function test_finished_tournament_cannot_be_deleted_but_can_be_hidden(): void
    {
        $this->category();
        $this->tournament->update(['status' => 'finished']);

        $this->actingAs($this->owner)->delete($this->url("/torneos/{$this->tournament->slug}"))
            ->assertSessionHas('error', fn ($m) => str_contains($m, 'no se elimina'));
        $this->assertModelExists($this->tournament);

        $this->actingAs($this->owner)->post($this->url("/torneos/{$this->tournament->slug}/visibilidad"), ['is_public' => false])
            ->assertSessionHas('success');
        $this->assertFalse($this->tournament->fresh()->is_public);
        auth()->logout();
        $this->get("/c/{$this->club->slug}/torneos/{$this->tournament->slug}")->assertNotFound();

        $this->actingAs($this->owner)->post($this->url("/torneos/{$this->tournament->slug}/visibilidad"), ['is_public' => true]);
        $this->assertTrue($this->tournament->fresh()->is_public);
    }

    public function test_category_without_capacity_accepts_everyone_and_draws_with_who_registered(): void
    {
        $cat = TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => '4ª', 'format' => CategoryFormat::GroupsKnockout,
            'price' => 0, 'capacity' => null,
        ]);
        $this->assertNull($cat->fresh()->spotsLeft());
        $regs = $this->pairs($cat, 16);
        $this->assertSame(16, collect($regs)->filter(fn ($r) => $r->status->value !== 'waitlist')->count());

        $this->actingAs($this->owner)->post($this->url("/categorias/{$cat->id}/sorteo"))->assertSessionHas('success');
        // 16 parejas en grupos de 3: 4 grupos de 3 y 1 de 4 (o similar), todas sorteadas
        $this->assertSame(16, \DB::table('tournament_group_registration')->count());
    }

    public function test_category_with_capacity_sends_extra_pairs_to_waitlist(): void
    {
        $cat = TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => '5ª', 'format' => CategoryFormat::GroupsKnockout,
            'price' => 0, 'capacity' => 2,
        ]);
        $regs = $this->pairs($cat, 3);
        $this->assertSame('waitlist', $regs[2]->status->value);
    }

    public function test_discount_lowers_what_the_pair_owes_and_is_audited(): void
    {
        $cat = TournamentCategory::create([
            'club_id' => $this->club->id, 'tournament_id' => $this->tournament->id, 'name' => '4ª', 'format' => CategoryFormat::RoundRobin, 'price' => 30000,
        ]);
        [$reg] = $this->pairs($cat, 1);

        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/rebaja"), ['discount' => 5000])
            ->assertSessionHasErrors('discount_reason');
        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/rebaja"), ['discount' => 40000, 'discount_reason' => 'x'])
            ->assertSessionHasErrors('discount');

        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/rebaja"), ['discount' => 5000, 'discount_reason' => 'Socio'])
            ->assertSessionHas('success', fn ($m) => str_contains($m, '25.000'));
        $reg->refresh();
        $this->assertSame(25000, $reg->balance());
        $this->assertTrue(AuditLog::withoutGlobalScopes()->where('action', 'registration.discount')->exists());

        // Pagando el resto queda confirmada
        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/pagos"), ['amount' => 25000, 'method' => 'cash']);
        $this->assertSame('confirmed', $reg->fresh()->status->value);
        $this->assertSame(0, $reg->fresh()->balance());

        // Quitar la rebaja vuelve a dejar saldo
        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/rebaja"), ['discount' => 0]);
        $this->assertSame(5000, $reg->fresh()->balance());
    }

    public function test_extras_are_noted_to_a_tournament_player_and_charged(): void
    {
        $cat = $this->category();
        [$reg] = $this->pairs($cat, 1);
        $rb = Product::create(['club_id' => $this->club->id, 'name' => 'Red Bull', 'price' => 2500, 'track_stock' => true, 'stock' => 5]);
        $grip = Product::create(['club_id' => $this->club->id, 'name' => 'Grip', 'price' => 4000, 'track_stock' => false]);

        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/consumos"), ['product_id' => $rb->id, 'quantity' => 2, 'player' => 1])
            ->assertSessionHas('success');
        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/consumos"), ['product_id' => $grip->id, 'quantity' => 1, 'player' => 2]);
        $this->assertSame(3, $rb->fresh()->stock);

        $regs = $this->actingAs($this->owner)->get($this->url("/torneos/{$this->tournament->slug}"))
            ->viewData('page')['props']['categories'][0]['registrations'];
        $this->assertSame(9000, $regs[0]['extras_due']);
        $this->assertSame($reg->player1->name, $regs[0]['extras'][0]['player']);

        // Cobrar sólo los del jugador 2
        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/consumos/cobrar"), ['method' => 'cash', 'user_id' => $reg->player2_id])
            ->assertSessionHas('success', fn ($m) => str_contains($m, '4.000'));
        $gripSale = Sale::withoutGlobalScopes()->where('concept', 'Grip')->first();
        $this->assertSame(0, $gripSale->fresh()->balance());

        // Anular ese pago: vuelve a quedar por cobrar
        $this->actingAs($this->owner)->post($this->url("/inscripciones/{$reg->id}/consumos/{$gripSale->id}/anular-pago"))->assertSessionHas('success');
        $this->assertSame(4000, $gripSale->fresh()->balance());
    }
}
