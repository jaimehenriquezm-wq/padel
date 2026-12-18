<?php

namespace Tests\Feature;

use App\Enums\PaymentMethod;
use App\Enums\ReservationStatus;
use App\Enums\SanctionReason;
use App\Enums\SanctionType;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CourtBlock;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Rate;
use App\Models\Reservation;
use App\Models\Sale;
use App\Services\CashRegisterService;
use App\Services\ClubSetupService;
use App\Services\HandoverService;
use App\Services\PaymentService;
use App\Services\PricingService;
use App\Services\ReservationService;
use App\Services\SanctionService;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class ReservationTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    protected function reserve(array $over = [])
    {
        return app(ReservationService::class)->create($this->club, array_merge([
            'court_id' => $this->courts[0]->id,
            'starts_at' => '2026-12-15 19:00',
            'minutes' => 90,
            'user_id' => $this->player()->id,
        ], $over), $this->owner);
    }

    public function test_price_uses_time_band_and_member_price(): void
    {
        $pricing = app(PricingService::class);
        $this->assertSame(24000, $pricing->price($this->courts[0], CarbonImmutable::parse('2026-12-15 19:00'), 90));
        $this->assertSame(18000, $pricing->price($this->courts[0], CarbonImmutable::parse('2026-12-15 10:00'), 90));
        $this->assertSame(12000, $pricing->price($this->courts[0], CarbonImmutable::parse('2026-12-15 10:00'), 60)); // prorrateo

        $member = $this->player();
        $member->membershipIn($this->club)->update(['is_member' => true]);
        $member->forgetMembershipCache();
        $this->assertSame(15000, $pricing->price($this->courts[0], CarbonImmutable::parse('2026-12-15 10:00'), 90, $member));
    }

    public function test_overlapping_reservation_is_rejected_but_other_court_is_free(): void
    {
        $this->reserve();
        $this->expectException(BusinessRuleException::class);
        try {
            $this->reserve(['starts_at' => '2026-12-15 20:00']);
        } finally {
            $this->assertNotNull($this->reserve(['court_id' => $this->courts[1]->id, 'starts_at' => '2026-12-15 20:00']));
        }
    }

    public function test_back_to_back_reservations_are_allowed(): void
    {
        $this->reserve();
        $r = $this->reserve(['starts_at' => '2026-12-15 20:30']);
        $this->assertSame(24000, $r->total);
    }

    public function test_block_and_closed_hours_prevent_booking(): void
    {
        CourtBlock::create(['club_id' => $this->club->id, 'court_id' => $this->courts[0]->id,
            'starts_at' => '2026-12-15 10:00', 'ends_at' => '2026-12-15 12:00', 'reason' => 'maintenance']);
        $this->assertThrows(fn () => $this->reserve(['starts_at' => '2026-12-15 11:00']), BusinessRuleException::class);
        $this->assertThrows(fn () => $this->reserve(['starts_at' => '2026-12-15 22:30']), BusinessRuleException::class, 'horario de apertura');
    }

    public function test_discount_requires_reason(): void
    {
        $this->assertThrows(fn () => $this->reserve(['discount' => 4000]), BusinessRuleException::class, 'motivo');
        $r = $this->reserve(['discount' => 4000, 'discount_reason' => 'Cliente frecuente']);
        $this->assertSame(20000, $r->total);
    }

    public function test_suspended_player_cannot_book(): void
    {
        $player = $this->player('Conflictivo');
        app(SanctionService::class)->apply($this->club, $player, [
            'type' => SanctionType::Temporary->value, 'reason' => SanctionReason::PhysicalAggression->value,
            'ends_at' => now()->addDays(30),
        ], $this->owner);

        $this->assertThrows(fn () => $this->reserve(['user_id' => $player->id]), BusinessRuleException::class, 'no puede reservar');
        // también como participante
        $this->assertThrows(fn () => $this->reserve(['participants' => [['user_id' => $player->id]]]), BusinessRuleException::class);
        // una amonestación no bloquea
        $other = $this->player();
        app(SanctionService::class)->apply($this->club, $other, ['type' => SanctionType::Warning->value, 'reason' => SanctionReason::Unsporting->value]);
        $this->assertNotNull($this->reserve(['user_id' => $other->id]));
    }

    public function test_expired_or_lifted_sanction_does_not_block(): void
    {
        $player = $this->player();
        $s = app(SanctionService::class)->apply($this->club, $player, ['type' => SanctionType::Indefinite->value, 'reason' => SanctionReason::Threats->value]);
        app(SanctionService::class)->lift($s, 'Se disculpó');
        $this->assertNotNull($this->reserve(['user_id' => $player->id]));
    }

    public function test_late_cancellation_charges_and_early_does_not(): void
    {
        $early = $this->reserve(['starts_at' => '2026-12-16 19:00']);
        app(ReservationService::class)->cancel($early, 'Lluvia');
        $this->assertSame(ReservationStatus::Cancelled, $early->status);
        $this->assertSame(0, $early->amountDue());

        $late = $this->reserve(['starts_at' => '2026-12-14 19:00']);
        app(ReservationService::class)->cancel($late);
        $this->assertSame(ReservationStatus::LateCancelled, $late->status);
        $this->assertSame(24000, $late->amountDue());
    }

    public function test_self_service_policies(): void
    {
        $player = $this->player();
        $svc = app(ReservationService::class);
        $this->assertThrows(fn () => $svc->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-30 10:00', 'minutes' => 90, 'user_id' => $player->id], $player, selfService: true), BusinessRuleException::class, 'anticipación');
        foreach (['15', '16', '17'] as $d) {
            $svc->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => "2026-12-$d 10:00", 'minutes' => 90, 'user_id' => $player->id], $player, selfService: true);
        }
        $this->assertThrows(fn () => $svc->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-18 10:00', 'minutes' => 90, 'user_id' => $player->id], $player, selfService: true), BusinessRuleException::class, 'máximo');
    }

    public function test_fixed_series_skips_conflicts(): void
    {
        $this->reserve(['starts_at' => '2026-12-22 19:00']); // martes
        $result = app(ReservationService::class)->createSeries($this->club, [
            'court_id' => $this->courts[0]->id, 'weekday' => 2, 'start_time' => '19:00', 'minutes' => 90,
            'starts_on' => '2026-12-14', 'ends_on' => '2027-01-12', 'guest_name' => 'Grupo martes',
        ], $this->owner);
        $this->assertSame(4, $result['created']); // 15/12, 29/12, 5/1, 12/1
        $this->assertCount(1, $result['skipped']);
    }

    public function test_payments_cash_register_and_handover(): void
    {
        $register = app(CashRegisterService::class)->open($this->club, 20000, $this->owner);
        $this->actingAs($this->owner);
        $r = $this->reserve();
        app(PaymentService::class)->register($r, 10000, PaymentMethod::Cash, $this->owner);
        $this->assertSame(ReservationStatus::Confirmed, $r->fresh()->status);
        app(PaymentService::class)->register($r->fresh(), 14000, PaymentMethod::Transfer, $this->owner);
        $this->assertSame(0, $r->fresh()->balance());
        $this->assertThrows(fn () => app(PaymentService::class)->register($r->fresh(), 1000, PaymentMethod::Cash), BusinessRuleException::class, 'saldo');

        $expected = app(CashRegisterService::class)->expected($register->fresh());
        $this->assertSame(30000, $expected['cash']);
        $closed = app(CashRegisterService::class)->close($register->fresh(), ['cash' => 29000, 'transfer' => 14000], $this->owner);
        $this->assertSame(-1000, $closed->difference);

        $h = app(HandoverService::class);
        $this->assertSame(10000, $h->pendingFor($this->club, $this->owner->id)['pending']);
        $h->handover($this->club, $this->owner, 10000);
        $this->assertSame(0, $h->pendingFor($this->club, $this->owner->id)['pending']);
    }

    public function test_tenant_scope_isolates_clubs(): void
    {
        $this->reserve();
        $other = app(ClubSetupService::class)->create(['name' => 'Otro Club']);
        app(CurrentClub::class)->set($other);
        $this->assertSame(0, Reservation::count());
        app(CurrentClub::class)->set($this->club);
        $this->assertSame(1, Reservation::count());
        app(CurrentClub::class)->set(null);
    }

    public function test_owner_can_delete_reservation_without_payments(): void
    {
        $r = $this->reserve();

        $this->actingAs($this->owner)->delete("/c/{$this->club->slug}/admin/reservas/{$r->id}")->assertSessionHas('success');

        $this->assertNull(Reservation::withoutGlobalScopes()->find($r->id));
        $this->assertTrue(AuditLog::withoutGlobalScopes()->where('action', 'reservation.deleted')->exists());
    }

    public function test_reservation_with_payments_must_be_refunded_before_deleting(): void
    {
        $r = $this->reserve();
        Payment::create(['club_id' => $this->club->id, 'payable_type' => $r->getMorphClass(), 'payable_id' => $r->id,
            'amount' => 5000, 'method' => 'cash', 'paid_at' => now()]);

        $this->actingAs($this->owner)->delete("/c/{$this->club->slug}/admin/reservas/{$r->id}")
            ->assertSessionHas('error', fn ($m) => str_contains($m, 'Reembolsa'));
        $this->assertNotNull(Reservation::withoutGlobalScopes()->find($r->id));
    }

    public function test_player_cannot_delete_reservations(): void
    {
        $r = $this->reserve();

        $this->actingAs($this->player())->delete("/c/{$this->club->slug}/admin/reservas/{$r->id}")->assertForbidden();
        $this->assertNotNull(Reservation::withoutGlobalScopes()->find($r->id));
    }

    public function test_reservation_without_rate_can_get_a_price_later(): void
    {
        Rate::withoutGlobalScopes()->delete();
        $r = $this->reserve(); // sin tarifas
        $this->assertSame(0, (int) $r->total);

        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/reservas/{$r->id}/valor", ['price' => 24000])
            ->assertSessionHas('success');
        $r->refresh();
        $this->assertSame(24000, (int) $r->total);
        $this->assertSame(24000, $r->balance());
        $this->assertSame('pending', $r->status->value);
    }

    public function test_extras_pay_all_and_void_payment(): void
    {
        $r = $this->reserve(['starts_at' => '2026-12-15 10:00']); // tarifa valle: $18.000
        $drink = Product::create(['club_id' => $this->club->id, 'name' => 'Bebida', 'price' => 1500, 'track_stock' => true, 'stock' => 10]);
        $base = "/c/{$this->club->slug}/admin/reservas/{$r->id}";

        $this->actingAs($this->owner)->post("$base/consumos", ['product_id' => $drink->id, 'quantity' => 2])->assertSessionHas('success');
        $this->assertSame(8, $drink->fresh()->stock);
        $show = $this->actingAs($this->owner)->getJson($base)->json();
        $this->assertSame(3000, $show['extras_due']);

        // Pago duplicado por error y luego anulado
        $this->actingAs($this->owner)->post("$base/pagos", ['amount' => 5000, 'method' => 'cash']);
        $this->actingAs($this->owner)->post("$base/pagos", ['amount' => 5000, 'method' => 'debit']);
        $dup = Payment::withoutGlobalScopes()->where('method', 'debit')->first();
        $this->actingAs($this->owner)->post("$base/pagos/{$dup->id}/anular")->assertSessionHas('success');
        $this->assertSame(5000, (int) $r->fresh()->paid);

        // Cobrar todo: 13.000 de cancha + 3.000 de consumos
        $this->actingAs($this->owner)->post("$base/cobrar-todo", ['method' => 'cash'])->assertSessionHas('success', fn ($m) => str_contains($m, '16.000'));
        $this->assertSame(0, $r->fresh()->balance());
        $this->assertSame(0, $this->actingAs($this->owner)->getJson($base)->json('extras_due'));

        // Un consumo pagado no se puede quitar sin anular su pago
        $sale = Sale::withoutGlobalScopes()->where('reservation_id', $r->id)->first();
        $this->actingAs($this->owner)->delete("$base/consumos/{$sale->id}")->assertSessionHas('error');
    }

    public function test_extras_per_player_are_charged_with_their_share(): void
    {
        $r = $this->reserve(['starts_at' => '2026-12-15 10:00']); // $18.000, 4 jugadores de $4.500
        $drink = Product::create(['club_id' => $this->club->id, 'name' => 'Red Bull', 'price' => 2500, 'track_stock' => false]);
        $base = "/c/{$this->club->slug}/admin/reservas/{$r->id}";
        $slot1 = $this->actingAs($this->owner)->getJson($base)->json('slots.0');

        $this->actingAs($this->owner)->post("$base/consumos", ['product_id' => $drink->id, 'quantity' => 1, 'participant_id' => $slot1['player']['id']])
            ->assertSessionHas('success');
        $show = $this->actingAs($this->owner)->getJson($base)->json();
        $this->assertSame(2500, $show['slots'][0]['extras_due']);
        $this->assertSame(0, $show['slots'][1]['extras_due']);

        $this->actingAs($this->owner)->post("$base/jugadores/1/cobrar-todo", ['method' => 'cash'])
            ->assertSessionHas('success', fn ($m) => str_contains($m, '7.000'));
        $show = $this->actingAs($this->owner)->getJson($base)->json();
        $this->assertSame(0, $show['slots'][0]['balance']);
        $this->assertSame(0, $show['extras_due']);
        $this->assertSame(13500, $r->fresh()->balance());
    }

    public function test_rate_presets_create_am_pm_and_weekend(): void
    {
        Rate::withoutGlobalScopes()->delete();
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/tarifas/tipicas", [
            'opens' => '08:00', 'split' => '18:00', 'closes' => '23:00', 'duration_minutes' => 90,
            'am_price' => 20000, 'pm_price' => 28000, 'weekend_price' => 26000,
        ])->assertSessionHas('success');
        $this->assertSame(['Fin de semana', 'Horario AM', 'Horario PM'], Rate::withoutGlobalScopes()->orderBy('name')->pluck('name')->all());
        $this->assertSame(28000, $this->reserve(['starts_at' => '2026-12-15 19:00'])->total); // martes PM
    }
}
