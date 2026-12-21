<?php

namespace Tests\Feature;

use App\Models\Reservation;
use App\Models\User;
use App\Notifications\InvitationNotification;
use App\Notifications\ReservationNotification;
use App\Services\InvitationService;
use App\Services\ReminderService;
use App\Services\ReservationService;
use App\Support\WhatsApp;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class NotificationTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    protected function reserve(string $start, ?User $user = null): Reservation
    {
        return app(ReservationService::class)->create($this->club, [
            'court_id' => $this->courts[0]->id, 'starts_at' => $start, 'minutes' => 90,
            'user_id' => ($user ?? $this->player())->id,
        ], $this->owner);
    }

    public function test_reservation_email_hides_price_unless_club_wants_it(): void
    {
        $r = $this->reserve('2026-12-15 19:00');
        $r->update(['total' => 20000]);
        $text = fn (string $event) => implode(' ', (new ReservationNotification($r->fresh(), $event))->toMail($r->user)->introLines);
        foreach (['created', 'reminder'] as $event) {
            $this->assertStringContainsString('una reserva a tu nombre', $text($event));
            $this->assertStringNotContainsString('$', $text($event));
        }
        $this->club->update(['settings' => ['reservation_email_price' => true]]);
        $this->assertStringContainsString('$20.000', $text('created'));
    }

    public function test_deleting_a_reservation_tells_the_player_it_was_cancelled(): void
    {
        $url = fn (Reservation $r, string $tail = '') => "/c/{$this->club->slug}/admin/reservas/{$r->id}{$tail}";
        $r = $this->reserve('2026-12-16 19:00');
        $cancelled = $this->reserve('2026-12-17 19:00');
        Notification::fake();
        $this->actingAs($this->owner)->delete($url($r))->assertSessionHas('success');
        $this->assertNull(Reservation::withoutGlobalScopes()->find($r->id));
        Notification::assertSentTo($r->user, ReservationNotification::class,
            fn ($n) => $n->event === 'cancelled' && str_contains(implode(' ', $n->toMail($r->user)->introLines), 'fue cancelada'));

        // Ya cancelada: se avisó al cancelar, no se repite al eliminarla.
        $this->post($url($cancelled, '/cancelar'))->assertSessionHas('success');
        $this->delete($url($cancelled))->assertSessionHas('success');
        Notification::assertSentToTimes($cancelled->user, ReservationNotification::class, 1);
    }

    public function test_reminder_is_sent_once_inside_the_window(): void
    {
        Notification::fake();
        $r = $this->reserve('2026-12-15 19:00');

        $this->travelTo(CarbonImmutable::parse('2026-12-15 15:00')); // 4 h antes: aún no (ajuste = 3 h)
        $this->assertSame(0, app(ReminderService::class)->sendDue());

        $this->travelTo(CarbonImmutable::parse('2026-12-15 16:30'));
        $this->assertSame(1, app(ReminderService::class)->sendDue());
        $this->assertSame(0, app(ReminderService::class)->sendDue());

        Notification::assertSentTo($r->user, ReservationNotification::class, fn ($n) => $n->event === 'reminder');
        $this->assertNotNull($r->fresh()->reminded_at);
    }

    public function test_no_reminder_when_booked_inside_the_window_or_cancelled(): void
    {
        Notification::fake();
        $this->reserve('2026-12-14 11:00'); // reservada 2 h antes: ya recibió la confirmación
        $this->assertSame(0, app(ReminderService::class)->sendDue());

        $cancelled = $this->reserve('2026-12-15 10:00');
        app(ReservationService::class)->cancel($cancelled, 'Prueba', waiveCharge: true);
        $this->travelTo(CarbonImmutable::parse('2026-12-15 08:00'));

        $this->assertSame(0, app(ReminderService::class)->sendDue());
    }

    public function test_reminder_can_be_disabled_by_the_club(): void
    {
        Notification::fake();
        $this->reserve('2026-12-15 19:00');
        $this->club->update(['settings' => ['reminder_hours' => 0]]);
        $this->travelTo(CarbonImmutable::parse('2026-12-15 17:00'));

        $this->assertSame(0, app(ReminderService::class)->sendDue());
    }

    public function test_invitation_token_lets_the_player_create_a_password(): void
    {
        Notification::fake();
        $user = $this->player();
        app(InvitationService::class)->invite($this->club, $user);

        $token = null;
        Notification::assertSentTo($user, InvitationNotification::class, function ($n) use (&$token) {
            $token = $n->token;

            return true;
        });
        $this->assertNotNull($user->membershipIn($this->club)->invited_at);

        // El enlace de invitación sigue sirviendo después de la hora que dura una recuperación normal.
        $this->travel(3)->days();
        $this->post(route('password.store'), [
            'token' => $token, 'email' => $user->email, 'invitation' => true,
            'password' => 'clave-nueva-123', 'password_confirmation' => 'clave-nueva-123',
        ])->assertRedirect(route('login'));

        $this->assertTrue(auth()->attempt(['email' => $user->email, 'password' => 'clave-nueva-123']));
    }

    public function test_staff_creating_a_player_without_password_sends_invitation(): void
    {
        Notification::fake();
        $this->actingAs($this->owner)
            ->post(route('admin.members.store', ['club' => $this->club->slug]), ['name' => 'Nuevo Jugador', 'email' => 'nuevo@example.com'])
            ->assertSessionHas('success');

        Notification::assertSentTo(User::where('email', 'nuevo@example.com')->first(), InvitationNotification::class);
    }

    public function test_whatsapp_number_and_message(): void
    {
        $this->assertSame('56912345678', WhatsApp::number('+56 9 1234 5678'));
        $this->assertSame('56912345678', WhatsApp::number('912345678'));
        $this->assertSame('56912345678', WhatsApp::number('1234 5678'));
        $this->assertNull(WhatsApp::number('123'));

        $user = $this->player();
        $user->update(['phone' => '9 8765 4321']);
        $link = WhatsApp::reservation($this->reserve('2026-12-15 19:00', $user)->fresh(), $this->club);
        $this->assertStringStartsWith('https://wa.me/56987654321?text=', $link);
        $text = rawurldecode(explode('text=', $link)[1]);
        $this->assertStringContainsString('Club Prueba', $text);
        $this->assertStringContainsString('Cancha 1', $text);
        $this->assertStringContainsString('19:00', $text);
    }
}
