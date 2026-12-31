<?php

namespace Tests\Feature;

use App\Enums\PaymentMethod;
use App\Enums\ReservationStatus;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Models\ClubProfile;
use App\Models\CoachProfile;
use App\Models\OpeningHour;
use App\Models\Rate;
use App\Models\Reservation;
use App\Models\ReservationSeries;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\DebtService;
use App\Services\PaymentService;
use App\Services\ReservationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Reservas: cobro de cancelaciones tardías, turnos fijos, mover con recotización, permisos y validaciones. */
class ReservationOperationsTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    private function url(string $path = ''): string
    {
        return "/c/{$this->club->slug}/admin{$path}";
    }

    private function reserve(array $over = []): Reservation
    {
        return app(ReservationService::class)->create($this->club, array_merge([
            'court_id' => $this->courts[0]->id,
            'starts_at' => '2026-12-15 19:00',
            'minutes' => 90,
            'user_id' => $this->player()->id,
        ], $over), $this->owner);
    }

    /** Persona del club con un perfil hecho a la medida. */
    private function staffWith(array $permissions): User
    {
        ClubProfile::create(['club_id' => $this->club->id, 'key' => 'custom', 'name' => 'A medida', 'permissions' => $permissions]);
        $u = User::create(['name' => 'Personal', 'email' => uniqid().'@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $u, ['custom']);

        return $u;
    }

    public function test_late_cancellation_charge_can_be_collected_from_the_sheet(): void
    {
        $r = $this->reserve(['starts_at' => '2026-12-14 19:00']);
        app(ReservationService::class)->cancel($r);
        $this->assertSame(ReservationStatus::LateCancelled, $r->fresh()->status);

        $json = $this->actingAs($this->owner)->getJson($this->url("/reservas/{$r->id}"))->assertOk()->json();
        $this->assertSame(24000, $json['balance']);
        $this->assertTrue($json['can']['cancel']);
        $this->assertArrayHasKey('register_open', $json);

        $this->actingAs($this->owner)->post($this->url("/reservas/{$r->id}/pagos"), ['amount' => 24000, 'method' => 'cash'])
            ->assertSessionMissing('error');
        $this->assertSame(0, $r->fresh()->balance());
    }

    public function test_list_with_balance_uses_amount_due_and_opens_by_id(): void
    {
        $late = $this->reserve(['starts_at' => '2026-12-14 19:00']);
        app(ReservationService::class)->cancel($late);
        app(PaymentService::class)->register($late->fresh(), 24000, PaymentMethod::Cash, $this->owner);
        $owing = $this->reserve(['starts_at' => '2026-12-16 10:00']);

        $ids = collect($this->actingAs($this->owner)->get($this->url('/reservas/lista?con_saldo=1&desde=xx'))
            ->assertOk()->viewData('page')['props']['reservations']['data'])->pluck('id')->all();
        $this->assertSame([$owing->id], $ids);
    }

    public function test_ending_a_fixed_series_cancels_only_future_dates_without_charge(): void
    {
        $result = app(ReservationService::class)->createSeries($this->club, [
            'court_id' => $this->courts[0]->id, 'weekday' => 1, 'start_time' => '19:00', 'minutes' => 90,
            'starts_on' => '2026-12-07', 'ends_on' => '2026-12-28', 'guest_name' => 'Grupo lunes',
        ], $this->owner);
        $series = $result['series'];
        $past = $series->reservations()->where('starts_at', '<', now())->first();
        $past->update(['status' => ReservationStatus::Played]);

        $this->actingAs($this->owner)->post($this->url("/turnos-fijos/{$series->id}/cancelar"))->assertSessionMissing('error');

        $this->assertSame(ReservationStatus::Played, $past->fresh()->status);
        $future = $series->reservations()->where('starts_at', '>', now())->get();
        $this->assertCount(3, $future); // 14, 21 y 28 de diciembre
        $this->assertTrue($future->every(fn ($r) => $r->status === ReservationStatus::Cancelled && $r->cancellation_charge === 0));
    }

    public function test_series_without_any_available_date_is_not_created_and_skipped_dates_are_reported(): void
    {
        $this->reserve(['starts_at' => '2026-12-15 19:00']);
        $this->assertThrows(fn () => app(ReservationService::class)->createSeries($this->club, [
            'court_id' => $this->courts[0]->id, 'weekday' => 2, 'start_time' => '19:00', 'minutes' => 90,
            'starts_on' => '2026-12-15', 'ends_on' => '2026-12-15', 'guest_name' => 'Nadie',
        ], $this->owner), BusinessRuleException::class, 'ninguna fecha');
        $this->assertSame(0, ReservationSeries::count());

        $this->actingAs($this->owner)->post($this->url('/turnos-fijos'), [
            'court_id' => $this->courts[0]->id, 'weekday' => 2, 'start_time' => '19:00', 'minutes' => 90,
            'starts_on' => '2026-12-15', 'ends_on' => '2026-12-22', 'guest_name' => 'Grupo martes',
        ])->assertSessionHas('success', fn ($m) => str_contains($m, '15/12/2026'));
    }

    public function test_moving_reprices_keeps_manual_price_and_rejects_below_paid(): void
    {
        $svc = app(ReservationService::class);
        $r = $this->reserve(['starts_at' => '2026-12-15 10:00']); // valle 90' = 18.000
        $moved = $svc->move($r, $this->courts[0]->id, '2026-12-15 19:00', 90); // punta
        $this->assertSame(24000, $moved->total);
        $moved = $svc->move($moved, $this->courts[0]->id, '2026-12-15 19:00', 60);
        $this->assertSame(16000, $moved->total);

        $manual = $this->reserve(['starts_at' => '2026-12-16 10:00', 'price' => 5000]);
        $this->assertSame(5000, $svc->move($manual, $this->courts[1]->id, '2026-12-16 19:00', 120)->total);

        $paid = $this->reserve(['starts_at' => '2026-12-17 19:00']);
        app(PaymentService::class)->register($paid, 24000, PaymentMethod::Transfer, $this->owner);
        $this->assertThrows(fn () => $svc->move($paid->fresh(), $this->courts[0]->id, '2026-12-17 10:00', 90), BusinessRuleException::class, 'Reembolsa');
        $this->assertSame('19:00', $paid->fresh()->starts_at->format('H:i'));
    }

    public function test_moving_a_class_recomputes_the_coach_amount(): void
    {
        $coach = User::create(['name' => 'Profe', 'email' => 'profe@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $coach, [Role::Coach->value]);
        CoachProfile::create(['club_id' => $this->club->id, 'user_id' => $coach->id, 'pay_mode' => 'hourly', 'rate' => 10000]);
        $r = $this->reserve(['starts_at' => '2026-12-15 10:00', 'coach_id' => $coach->id, 'type' => 'class']);
        $this->assertSame(15000, $r->coach_amount);
        $this->assertSame(10000, app(ReservationService::class)->move($r, $this->courts[0]->id, '2026-12-15 10:00', 60)->coach_amount);
    }

    public function test_create_with_payment_is_atomic_and_requires_collect_permission(): void
    {
        $data = ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 10:00', 'minutes' => 90, 'guest_name' => 'Invitado',
            'pay_amount' => 99999, 'pay_method' => 'cash'];
        $this->actingAs($this->owner)->post($this->url('/reservas'), $data)->assertSessionHas('error');
        $this->assertSame(0, Reservation::count());

        $desk = $this->staffWith(['reservations.view', 'reservations.manage']);
        $this->actingAs($desk)->post($this->url('/reservas'), ['pay_amount' => 1000] + $data)
            ->assertSessionHas('error', fn ($m) => str_contains($m, 'cobrar'));
        $this->assertSame(0, Reservation::count());
    }

    public function test_paid_played_reservations_cannot_be_cancelled_and_cancelled_ones_are_not_reactivated(): void
    {
        $r = $this->reserve();
        $r->update(['status' => ReservationStatus::Played]);
        app(PaymentService::class)->register($r, 5000, PaymentMethod::Cash->value, $this->owner);
        $this->actingAs($this->owner)->post($this->url("/reservas/{$r->id}/cancelar"))->assertSessionHas('error');
        $this->assertSame(ReservationStatus::Played, $r->fresh()->status);

        $c = $this->reserve(['starts_at' => '2026-12-18 19:00']);
        app(ReservationService::class)->cancel($c);
        $this->actingAs($this->owner)->post($this->url("/reservas/{$c->id}/estado"), ['status' => 'confirmed'])->assertSessionHas('error');
        $this->assertSame(ReservationStatus::Cancelled, $c->fresh()->status);
    }

    public function test_unpaid_reservation_marked_played_after_its_time_can_be_cancelled_without_debt(): void
    {
        Notification::fake();
        $r = $this->reserve(['starts_at' => '2026-12-14 17:00']);
        $this->travelTo(CarbonImmutable::parse('2026-12-14 19:00')); // pasó la hora y nadie llegó
        app(ReservationService::class)->closeFinished();
        $this->assertSame(ReservationStatus::Played, $r->fresh()->status);
        $this->assertNotEmpty(app(DebtService::class)->people($this->club));

        $this->actingAs($this->owner)->post($this->url("/reservas/{$r->id}/cancelar"), ['waive' => true])->assertSessionHas('success');
        $this->assertSame([ReservationStatus::Cancelled, 0], [$r->fresh()->status, (int) $r->fresh()->cancellation_charge]);
        $this->assertEmpty(app(DebtService::class)->people($this->club));
        Notification::assertNothingSent();
    }

    public function test_waiving_the_late_charge_requires_discount_permission(): void
    {
        $r = $this->reserve(['starts_at' => '2026-12-14 19:00']);
        $desk = $this->staffWith(['reservations.view', 'reservations.cancel']);
        $this->actingAs($desk)->post($this->url("/reservas/{$r->id}/cancelar"), ['waive' => true])->assertSessionHas('error');
        $this->assertFalse($r->fresh()->isCancelled());
        $this->actingAs($desk)->post($this->url("/reservas/{$r->id}/cancelar"))->assertSessionMissing('error');
        $this->assertSame(ReservationStatus::LateCancelled, $r->fresh()->status);
    }

    public function test_holder_and_participants_must_belong_to_the_club(): void
    {
        $outsider = User::create(['name' => 'Ajeno', 'email' => 'ajeno@example.com']);
        $base = ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 10:00', 'minutes' => 90];
        $this->actingAs($this->owner)->post($this->url('/reservas'), $base + ['user_id' => $outsider->id])->assertSessionHasErrors('user_id');
        $this->actingAs($this->owner)->post($this->url('/reservas'), $base + ['guest_name' => 'X', 'participants' => [['user_id' => 999999]]])
            ->assertSessionHasErrors('participants.0.user_id');
        $this->assertSame(0, Reservation::count());
        $this->assertThrows(fn () => $this->reserve(['user_id' => $outsider->id]), BusinessRuleException::class, 'no pertenece');
    }

    public function test_self_service_booking_needs_a_rate(): void
    {
        Rate::query()->delete();
        $this->assertThrows(fn () => app(ReservationService::class)->create($this->club, [
            'court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 10:00', 'minutes' => 90, 'user_id' => $this->player()->id,
        ], null, selfService: true), BusinessRuleException::class, 'tarifa');
        // El personal sí puede (la pantalla avisa y permite un precio manual).
        $this->assertSame(0, $this->reserve(['starts_at' => '2026-12-15 10:00'])->total);
    }

    public function test_clubs_closing_after_midnight_book_and_show_the_early_hours(): void
    {
        foreach (range(1, 7) as $wd) {
            OpeningHour::updateOrCreate(['club_id' => $this->club->id, 'weekday' => $wd], ['closed' => false, 'opens_at' => '08:00', 'closes_at' => '02:00']);
        }
        $r = $this->reserve(['starts_at' => '2026-12-16 00:30', 'price' => 20000]);
        $this->assertSame('2026-12-16', $r->starts_at->toDateString());

        $props = $this->actingAs($this->owner)->get($this->url('/reservas?fecha=2026-12-15'))->assertOk()->viewData('page')['props'];
        $this->assertContains($r->id, collect($props['reservations'])->pluck('id')->all());
        $this->assertNotContains($r->id, collect($this->actingAs($this->owner)->get($this->url('/reservas?fecha=2026-12-16'))
            ->viewData('page')['props']['reservations'])->pluck('id')->all());
    }

    public function test_grid_keeps_reservations_on_inactive_courts_and_outside_hours(): void
    {
        $r = $this->reserve(['court_id' => $this->courts[2]->id, 'starts_at' => '2026-12-15 19:00']);
        $this->courts[2]->update(['status' => 'maintenance']);
        OpeningHour::updateOrCreate(['club_id' => $this->club->id, 'weekday' => 2], ['closed' => false, 'opens_at' => '08:00', 'closes_at' => '18:00']);

        $props = $this->actingAs($this->owner)->get($this->url('/reservas?fecha=2026-12-15'))->assertOk()->viewData('page')['props'];
        $court = collect($props['courts'])->firstWhere('id', $this->courts[2]->id);
        $this->assertTrue($court['off']);
        $this->assertTrue(collect($props['reservations'])->firstWhere('id', $r->id)['off_hours']);
    }

    public function test_invalid_dates_in_the_url_fall_back_to_today(): void
    {
        foreach (['/reservas?fecha=x', '/reservas/lista?desde=x&hasta=2026-99-99', '/caja?fecha=nope', '/reportes?desde=x&hasta=y',
            '/profesores?desde=x', '/turnos?semana=x', '/turnos/reporte?desde=x', '/finanzas?desde=x'] as $path) {
            $this->actingAs($this->owner)->get($this->url($path))->assertOk();
        }
    }

    public function test_csv_export_neutralizes_formulas(): void
    {
        $this->reserve(['user_id' => null, 'guest_name' => '=HYPERLINK("http://x")', 'starts_at' => '2026-12-15 10:00']);
        $csv = $this->actingAs($this->owner)->get($this->url('/reportes/exportar?desde=2026-12-15&hasta=2026-12-15'))->assertOk()->streamedContent();
        $this->assertStringContainsString("'=HYPERLINK", $csv);
    }

    public function test_late_cancellation_charge_can_be_waived_afterwards(): void
    {
        $r = $this->reserve(['starts_at' => '2026-12-14 19:00']);
        $url = $this->url("/reservas/{$r->id}/quitar-multa");
        $this->actingAs($this->owner)->post($url)->assertSessionHas('error'); // vigente: no hay multa
        app(ReservationService::class)->cancel($r);
        $this->assertCount(1, app(DebtService::class)->people($this->club));

        $this->actingAs($this->staffWith(['reservations.view', 'reservations.cancel']))->post($url);
        $this->assertSame(24000, $r->fresh()->balance());

        $this->actingAs($this->owner)->post($url)->assertSessionHas('success');
        $this->assertSame(0, $r->fresh()->balance());
        $this->assertSame(ReservationStatus::LateCancelled, $r->fresh()->status);
        $this->assertCount(0, app(DebtService::class)->people($this->club));
        $this->assertDatabaseHas('audit_logs', ['action' => 'reservation.charge_waived', 'auditable_id' => $r->id]);
    }

    public function test_waiving_a_partly_paid_charge_keeps_what_was_paid(): void
    {
        $r = $this->reserve(['starts_at' => '2026-12-14 19:00']);
        app(ReservationService::class)->cancel($r);
        $r->forceFill(['paid' => 10000])->save();

        app(ReservationService::class)->waiveCancellationCharge($r);
        $this->assertSame(10000, $r->fresh()->amountDue());
        $this->assertSame(0, $r->fresh()->balance());
    }
}
