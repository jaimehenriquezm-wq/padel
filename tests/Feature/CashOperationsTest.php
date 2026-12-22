<?php

namespace Tests\Feature;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Enums\Role;
use App\Enums\SettlementStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\ClubProfile;
use App\Models\CoachProfile;
use App\Models\CoachSettlement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use App\Services\BalanceService;
use App\Services\CashRegisterService;
use App\Services\ClubSetupService;
use App\Services\PaymentService;
use App\Services\ReportService;
use App\Services\ReservationService;
use App\Services\ShiftService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Caja: reembolsos, ventas anuladas, cobros sin caja, gastos, por cobrar, liquidaciones y turnos de noche. */
class CashOperationsTest extends TestCase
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

    private function product(int $stock = 10): Product
    {
        return Product::create(['club_id' => $this->club->id, 'name' => 'Bebida', 'category' => 'drinks', 'price' => 1500, 'track_stock' => true, 'stock' => $stock]);
    }

    private function sell(Product $p, int $qty, array $extra = [], ?User $as = null)
    {
        return $this->actingAs($as ?? $this->owner)->post($this->url('/ventas'), ['product_id' => $p->id, 'quantity' => $qty, 'method' => 'cash', ...$extra]);
    }

    private function staffWith(array $permissions): User
    {
        ClubProfile::create(['club_id' => $this->club->id, 'key' => 'custom', 'name' => 'A medida', 'permissions' => $permissions]);
        $u = User::create(['name' => 'Personal', 'email' => uniqid().'@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $u, ['custom']);

        return $u;
    }

    public function test_refunding_a_sale_payment_voids_the_sale_and_restores_stock(): void
    {
        $p = $this->product();
        $this->sell($p, 2)->assertSessionMissing('error');
        $sale = Sale::latest('id')->first();
        $this->assertSame(8, $p->fresh()->stock);

        $payment = $sale->payments()->first();
        $this->actingAs($this->owner)->post($this->url("/pagos/{$payment->id}/reembolso"), ['reason' => 'Se equivocó'])->assertSessionMissing('error');

        $sale->refresh();
        $this->assertTrue($sale->isVoided());
        $this->assertSame(0, $sale->balance());
        $this->assertSame(10, $p->fresh()->stock);

        // Reembolsar de nuevo no procede.
        $this->actingAs($this->owner)->post($this->url("/pagos/{$payment->id}/reembolso"), ['reason' => 'Otra vez'])->assertSessionHas('error');
    }

    public function test_voiding_an_on_account_sale_removes_the_debt(): void
    {
        $player = $this->player();
        $p = $this->product();
        $this->sell($p, 1, ['method' => 'account', 'user_id' => $player->id])->assertSessionMissing('error');
        $sale = Sale::latest('id')->first();
        $this->assertSame(1500, app(BalanceService::class)->balanceFor($this->club, $player->id));

        $this->actingAs($this->owner)->post($this->url("/ventas/{$sale->id}/anular"), ['reason' => 'No era suyo'])->assertSessionMissing('error');
        $this->assertSame(0, app(BalanceService::class)->balanceFor($this->club, $player->id));
        $this->assertSame(10, $p->fresh()->stock);
    }

    public function test_online_payments_cannot_be_refunded_from_the_register(): void
    {
        $r = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00',
            'minutes' => 90, 'guest_name' => 'X'], $this->owner);
        $payment = Payment::create(['club_id' => $this->club->id, 'payable_type' => $r->getMorphClass(), 'payable_id' => $r->id,
            'amount' => 24000, 'method' => PaymentMethod::Flow, 'status' => PaymentStatus::Paid, 'paid_at' => now()]);
        $this->assertThrows(fn () => app(PaymentService::class)->refund($payment, 'x'), BusinessRuleException::class, 'Flow');
    }

    public function test_cash_refund_comes_out_of_todays_open_register(): void
    {
        $registers = app(CashRegisterService::class);
        $first = $registers->open($this->club, 0, $this->owner);
        $r = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00',
            'minutes' => 90, 'guest_name' => 'X'], $this->owner);
        $payment = app(PaymentService::class)->register($r, 10000, PaymentMethod::Cash, $this->owner);
        $registers->close($first->fresh(), ['cash' => 10000], $this->owner);

        $second = $registers->open($this->club, 5000, $this->owner);
        app(PaymentService::class)->refund($payment, 'Devolución', $this->owner);
        $this->assertSame(-5000, $registers->expected($second->fresh())['cash']); // 5.000 de fondo − 10.000 devueltos
        $this->assertSame(10000, $first->fresh()->expected['cash']);
    }

    public function test_payments_without_open_register_join_the_register_opened_that_day(): void
    {
        $r = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00',
            'minutes' => 90, 'guest_name' => 'X'], $this->owner);
        $payment = app(PaymentService::class)->register($r, 7000, PaymentMethod::Cash, $this->owner);
        $this->assertNull($payment->cash_register_id);
        $this->assertSame(['count' => 1, 'amount' => 7000], app(CashRegisterService::class)->orphanPayments($this->club));

        $register = app(CashRegisterService::class)->open($this->club, 0, $this->owner);
        $this->assertSame($register->id, $payment->fresh()->cash_register_id);
        $this->assertSame(7000, app(CashRegisterService::class)->expected($register)['cash']);
    }

    public function test_cash_expenses_only_leave_the_register_when_entered_today_from_cash(): void
    {
        $register = app(CashRegisterService::class)->open($this->club, 0, $this->owner);
        $base = ['category' => 'maintenance', 'description' => 'Escoba', 'amount' => 3000, 'method' => 'cash'];

        $this->actingAs($this->owner)->post($this->url('/finanzas/gastos'), $base + ['kind' => 'variable', 'spent_on' => '2026-12-14'])->assertSessionMissing('error');
        $this->actingAs($this->owner)->post($this->url('/gastos'), $base + ['spent_on' => '2026-12-10'])->assertSessionMissing('error');
        $this->actingAs($this->owner)->post($this->url('/gastos'), $base + ['spent_on' => '2026-12-14'])->assertSessionMissing('error');

        $this->assertSame(1, Expense::where('cash_register_id', $register->id)->count());
        $this->assertSame(-3000, app(CashRegisterService::class)->expected($register)['cash']);
    }

    public function test_changing_a_catalog_price_requires_discount_permission_and_is_audited(): void
    {
        $p = $this->product();
        $desk = $this->staffWith(['cash.view', 'sales.create', 'payments.collect']);
        $this->sell($p, 1, ['unit_price' => 500], $desk)->assertSessionHas('error');
        $this->assertSame(10, $p->fresh()->stock);

        $this->sell($p, 1, ['unit_price' => 1000])->assertSessionMissing('error');
        $this->assertSame(1000, (int) Sale::latest('id')->first()->total);
        $this->assertTrue(AuditLog::where('action', 'sale.price_override')->exists());
    }

    public function test_pending_total_is_the_same_in_finance_and_reports_and_includes_guests(): void
    {
        $r = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-14 10:00',
            'minutes' => 90, 'guest_name' => 'Invitado'], $this->owner);
        $r->update(['status' => 'played']);
        $from = CarbonImmutable::parse('2026-12-01');
        $to = CarbonImmutable::parse('2026-12-14');

        $this->assertSame(18000, app(BalanceService::class)->pendingTotal($this->club));
        $this->assertSame(18000, app(ReportService::class)->income($this->club, $from, $to)['pending_balance']);
        $this->assertSame(0, app(ReportService::class)->income($this->club, $from, $from)['pending_balance']);
        $finance = $this->actingAs($this->owner)->get($this->url('/finanzas'))->viewData('page')['props']['summary'];
        $this->assertSame(18000, $finance['pending_total']);
    }

    public function test_draft_settlements_can_be_deleted_and_rate_changes_recompute_classes(): void
    {
        $coach = User::create(['name' => 'Profe', 'email' => 'profe@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $coach, [Role::Coach->value]);
        CoachProfile::create(['club_id' => $this->club->id, 'user_id' => $coach->id, 'pay_mode' => 'hourly', 'rate' => 10000]);
        $class = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 10:00',
            'minutes' => 60, 'guest_name' => 'Clase', 'coach_id' => $coach->id, 'type' => 'class'], $this->owner);
        $this->assertSame(10000, $class->coach_amount);

        $this->actingAs($this->owner)->put($this->url("/profesores/{$coach->id}"), ['pay_mode' => 'hourly', 'rate' => 12000])->assertSessionMissing('error');
        $this->assertSame(12000, $class->fresh()->coach_amount);

        $draft = CoachSettlement::create(['club_id' => $this->club->id, 'coach_id' => $coach->id, 'period_start' => '2026-12-01',
            'period_end' => '2026-12-07', 'hours' => 0, 'classes_count' => 0, 'amount' => 0, 'total' => 0, 'status' => SettlementStatus::Draft]);
        $this->actingAs($this->owner)->delete($this->url("/liquidaciones/{$draft->id}"))->assertSessionMissing('error');
        $this->assertNull(CoachSettlement::find($draft->id));

        $paid = CoachSettlement::create(['club_id' => $this->club->id, 'coach_id' => $coach->id, 'period_start' => '2026-12-08',
            'period_end' => '2026-12-31', 'hours' => 1, 'classes_count' => 1, 'amount' => 12000, 'total' => 12000, 'status' => SettlementStatus::Paid]);
        $this->actingAs($this->owner)->delete($this->url("/liquidaciones/{$paid->id}"))->assertSessionHas('error');
        // Clases ya liquidadas (pagadas) no cambian con una nueva tarifa.
        $this->actingAs($this->owner)->put($this->url("/profesores/{$coach->id}"), ['pay_mode' => 'hourly', 'rate' => 20000]);
        $this->assertSame(12000, $class->fresh()->coach_amount);
    }

    public function test_handover_recipient_must_belong_to_the_club(): void
    {
        $outsider = User::create(['name' => 'Ajeno', 'email' => 'ajeno@example.com']);
        $this->actingAs($this->owner)->post($this->url('/rendiciones'), ['amount' => 1000, 'method' => 'cash', 'to_user_id' => $outsider->id])
            ->assertSessionHasErrors('to_user_id');
    }

    public function test_night_shifts_cross_midnight(): void
    {
        $staff = User::create(['name' => 'Nocturno', 'email' => 'noche@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $staff, [Role::Reception->value]);
        $shift = app(ShiftService::class)->save($this->club, ['date' => '2026-12-14', 'starts_at' => '18:00', 'ends_at' => '02:00', 'user_ids' => [$staff->id]], $this->owner);
        $this->assertSame(8 * 60, $shift->minutes());
        $this->assertSame('00:00', ShiftService::hhmm(24 * 60));
        $this->assertSame('01:30', ShiftService::hhmm(25 * 60 + 30));
    }

    public function test_payment_method_can_be_corrected_unless_its_register_is_closed(): void
    {
        $p = $this->product();
        $this->sell($p, 1)->assertSessionMissing('error');
        $payment = Sale::latest('id')->first()->payments()->first();
        $this->assertSame('cash', $payment->method->value);

        $this->actingAs($this->owner)->post($this->url("/pagos/{$payment->id}/metodo"), ['method' => 'debit'])->assertSessionMissing('error');
        $this->assertSame('debit', $payment->fresh()->method->value);
        $this->assertSame('paid', $payment->fresh()->status->value);
        $this->assertDatabaseHas('audit_logs', ['action' => 'payment.method_changed']);

        // Flow no se elige a mano.
        $this->actingAs($this->owner)->post($this->url("/pagos/{$payment->id}/metodo"), ['method' => 'flow'])->assertSessionHasErrors('method');

        // Pago de una caja cerrada: no se cambia.
        $register = \App\Models\CashRegister::create(['club_id' => $this->club->id, 'opened_by' => $this->owner->id, 'opened_at' => now()->subHour(), 'closed_at' => now(), 'opening_amount' => 0]);
        $payment->update(['cash_register_id' => $register->id]);
        $this->actingAs($this->owner)->post($this->url("/pagos/{$payment->id}/metodo"), ['method' => 'cash'])->assertSessionHas('error');
        $this->assertSame('debit', $payment->fresh()->method->value);
    }
}
