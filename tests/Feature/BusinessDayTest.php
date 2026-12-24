<?php

namespace Tests\Feature;

use App\Models\CashRegister;
use App\Models\Payment;
use App\Models\Sale;
use App\Services\CashRegisterService;
use App\Services\FinanceService;
use App\Services\SaleService;
use App\Support\BusinessDay;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class BusinessDayTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        app(CurrentClub::class)->set($this->club);
    }

    protected function sell(array $extra = []): Sale
    {
        return app(SaleService::class)->sell($this->club, ['concept' => 'Agua', 'quantity' => 1, 'unit_price' => 1000, 'method' => 'cash'] + $extra, $this->owner);
    }

    public function test_payments_after_midnight_count_for_the_previous_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-21 23:30'));
        $this->sell();
        $this->travelTo(CarbonImmutable::parse('2026-12-22 01:15'));
        $this->sell();
        $this->assertSame('2026-12-21', BusinessDay::today($this->club)->toDateString());

        $day = app(FinanceService::class)->summary($this->club, CarbonImmutable::parse('2026-12-21'), CarbonImmutable::parse('2026-12-21'));
        $this->assertSame(2000, $day['income']['total']);
        $this->assertSame(2, $day['sales']['count']);
        $next = app(FinanceService::class)->summary($this->club, CarbonImmutable::parse('2026-12-22'), CarbonImmutable::parse('2026-12-22'));
        $this->assertSame(0, $next['income']['total']);

        // Al abrir la caja de madrugada se suman los cobros sin caja de toda la jornada (desde las 4:00 del día 21).
        $register = app(CashRegisterService::class)->open($this->club, 0, $this->owner);
        $this->assertSame(2, Payment::where('cash_register_id', $register->id)->count());

        // Con cierre a medianoche (0), vuelve al día calendario.
        $this->club->update(['settings' => ['day_cutoff_hour' => 0]]);
        $this->assertSame('2026-12-22', BusinessDay::today($this->club->fresh())->toDateString());
    }

    public function test_sale_can_be_registered_for_a_previous_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-22 18:00'));
        CashRegister::create(['club_id' => $this->club->id, 'opened_by' => $this->owner->id, 'opened_at' => now()->subHour(), 'opening_amount' => 0]);

        $this->actingAs($this->owner)->post('/c/'.$this->club->slug.'/admin/ventas', [
            'method' => 'cash', 'date' => '2026-12-21', 'items' => [['concept' => 'Agua', 'quantity' => 2, 'unit_price' => 1000]],
        ])->assertSessionHas('success');
        $sale = Sale::latest('id')->first();
        $this->assertSame('2026-12-21 23:59', $sale->sold_at->format('Y-m-d H:i'));
        $payment = $sale->payments()->first();
        $this->assertSame('2026-12-21', $payment->paid_at->toDateString());
        $this->assertNull($payment->cash_register_id); // la caja abierta hoy no estaba abierta ayer

        $this->assertSame(2000, app(FinanceService::class)->summary($this->club, CarbonImmutable::parse('2026-12-21'), CarbonImmutable::parse('2026-12-21'))['income']['total']);

        // Ni futuro ni más de 7 días atrás.
        $this->actingAs($this->owner)->post('/c/'.$this->club->slug.'/admin/ventas', [
            'method' => 'cash', 'date' => '2026-12-10', 'items' => [['concept' => 'Agua', 'quantity' => 1, 'unit_price' => 1000]],
        ])->assertSessionHas('error');
        $this->actingAs($this->owner)->post('/c/'.$this->club->slug.'/admin/ventas', [
            'method' => 'cash', 'date' => '2026-12-23', 'items' => [['concept' => 'Agua', 'quantity' => 1, 'unit_price' => 1000]],
        ])->assertSessionHas('error');
    }

    public function test_cash_lists_who_paid_each_payment(): void
    {
        $this->sell(['customer_name' => 'Pedro Mesón']);
        $payment = Payment::latest('id')->first();
        $payment->update(['user_id' => null]);
        $this->assertSame('Pedro Mesón', $payment->fresh()->payerName());

        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/caja")->assertOk()
            ->assertInertia(fn ($page) => $page->where('payments.0.payer', 'Pedro Mesón'));
    }
}
