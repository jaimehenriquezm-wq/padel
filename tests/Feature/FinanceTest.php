<?php

namespace Tests\Feature;

use App\Enums\ExpenseKind;
use App\Exceptions\BusinessRuleException;
use App\Models\Expense;
use App\Services\BalanceService;
use App\Services\CashRegisterService;
use App\Services\ExpenseService;
use App\Services\FinanceService;
use App\Services\SaleService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 12:00'));
        $this->actingAs($this->owner);
        app(CashRegisterService::class)->open($this->club, 0, $this->owner);
    }

    protected function sell(array $over = [])
    {
        return app(SaleService::class)->sell($this->club, array_merge(['concept' => 'Bebida', 'quantity' => 2, 'unit_price' => 1500, 'method' => 'cash'], $over), $this->owner);
    }

    public function test_sale_on_account_becomes_player_debt_until_paid(): void
    {
        $player = $this->player();
        $sale = $this->sell(['user_id' => $player->id, 'method' => SaleService::ON_ACCOUNT]);

        $this->assertSame(0, $sale->fresh()->paid);
        $this->assertSame(3000, app(BalanceService::class)->balanceFor($this->club, $player->id));

        $this->post(route('admin.sales.pay', ['club' => $this->club->slug, 'sale' => $sale->id]), ['amount' => 3000, 'method' => 'transfer'])->assertSessionHas('success');
        $this->assertSame(0, app(BalanceService::class)->balanceFor($this->club, $player->id));
    }

    public function test_sale_on_account_requires_a_player_but_walk_ins_are_allowed(): void
    {
        $walkIn = $this->sell(['customer_name' => 'Visita']);
        $this->assertSame('Visita', $walkIn->customerName());
        $this->assertSame(3000, $walkIn->fresh()->paid);

        $this->expectException(BusinessRuleException::class);
        $this->sell(['method' => SaleService::ON_ACCOUNT]);
    }

    public function test_expense_kind_follows_category_unless_given(): void
    {
        $service = app(ExpenseService::class);
        $internet = $service->create($this->club, ['category' => 'internet', 'description' => 'Fibra', 'amount' => 30000, 'method' => 'transfer'], $this->owner);
        $light = $service->create($this->club, ['category' => 'electricity', 'description' => 'Luz', 'amount' => 150000, 'method' => 'transfer'], $this->owner);
        $other = $service->create($this->club, ['category' => 'other', 'kind' => 'fixed', 'description' => 'Hosting', 'amount' => 9000, 'method' => 'transfer'], $this->owner);

        $this->assertSame(ExpenseKind::Fixed, $internet->kind);
        $this->assertSame(ExpenseKind::Variable, $light->kind);
        $this->assertSame(ExpenseKind::Fixed, $other->kind);
    }

    public function test_copy_fixed_expenses_from_previous_month_skips_existing(): void
    {
        $service = app(ExpenseService::class);
        foreach ([['internet', 'Fibra', 30000, '2026-11-10'], ['rent', 'Arriendo', 1500000, '2026-11-30'], ['electricity', 'Luz', 150000, '2026-11-18']] as [$c, $d, $a, $on]) {
            $service->create($this->club, ['category' => $c, 'description' => $d, 'amount' => $a, 'method' => 'transfer', 'spent_on' => $on], $this->owner);
        }
        $service->create($this->club, ['category' => 'internet', 'description' => 'Fibra', 'amount' => 31000, 'method' => 'transfer', 'spent_on' => '2026-12-10'], $this->owner);

        $this->assertSame(1, $service->copyFixedFromPreviousMonth($this->club, CarbonImmutable::parse('2026-12-01'), $this->owner));
        $copied = Expense::where('description', 'Arriendo')->where('spent_on', '>=', '2026-12-01')->first();
        $this->assertSame('2026-12-30', $copied->spent_on->toDateString());
        $this->assertSame(0, $service->copyFixedFromPreviousMonth($this->club, CarbonImmutable::parse('2026-12-01'), $this->owner));
    }

    public function test_summary_computes_income_expenses_and_profit(): void
    {
        $player = $this->player();
        $this->sell(['user_id' => $player->id]);                                         // 3.000 cobrado
        $this->sell(['user_id' => $player->id, 'method' => SaleService::ON_ACCOUNT]);    // 3.000 por cobrar
        $this->sell();                                                                  // 3.000 cobrado, sin jugador
        $service = app(ExpenseService::class);
        $service->create($this->club, ['category' => 'internet', 'description' => 'Fibra', 'amount' => 2000, 'method' => 'transfer'], $this->owner);
        $service->create($this->club, ['category' => 'water', 'description' => 'Agua', 'amount' => 1000, 'method' => 'transfer'], $this->owner);

        $s = app(FinanceService::class)->summary($this->club, CarbonImmutable::parse('2026-12-01'), CarbonImmutable::parse('2026-12-14'));

        $this->assertSame(6000, $s['income']['total']);
        $this->assertSame(3000, $s['expenses']['total']);
        $this->assertSame(2000, $s['expenses']['fixed']);
        $this->assertSame(1000, $s['expenses']['variable']);
        $this->assertSame(3000, $s['profit']['amount']);
        $this->assertSame(9000, $s['sales']['total']);
        $this->assertSame(3000, $s['sales']['on_account']);
        $this->assertSame(6000, $s['sales']['top_customers'][0]['total']);
        $this->assertEqualsWithDelta(66.7, $s['sales']['with_player_rate'], 0.1);
        $this->assertSame(3000, $s['pending_total']);
    }

    public function test_finance_routes_create_update_and_delete_expenses(): void
    {
        $base = ['club' => $this->club->slug];
        $this->post(route('admin.finance.expenses.store', $base), ['category' => 'phone', 'kind' => 'fixed', 'description' => 'Plan', 'amount' => 19990, 'method' => 'transfer', 'spent_on' => '2026-12-05'])
            ->assertSessionHas('success');
        $e = Expense::first();
        $this->put(route('admin.finance.expenses.update', $base + ['expense' => $e->id]), ['category' => 'phone', 'kind' => 'fixed', 'description' => 'Plan', 'amount' => 21990, 'method' => 'transfer', 'spent_on' => '2026-12-05'])
            ->assertSessionHas('success');
        $this->assertSame(21990, $e->fresh()->amount);
        $this->delete(route('admin.finance.expenses.destroy', $base + ['expense' => $e->id]))->assertSessionHas('success');
        $this->assertSame(0, Expense::count());
    }

    public function test_expenses_by_month_groups_by_category_and_moves_the_window(): void
    {
        $service = app(ExpenseService::class);
        foreach ([['electricity', 100000, '2026-11-30'], ['electricity', 120000, '2026-12-31'], ['water', 40000, '2026-12-01'], ['rent', 900000, '2026-06-30']] as [$c, $a, $on]) {
            $service->create($this->club, ['category' => $c, 'description' => $c, 'amount' => $a, 'method' => 'transfer', 'spent_on' => $on], $this->owner);
        }
        $finance = app(FinanceService::class);

        $now = $finance->expensesByMonth($this->club, CarbonImmutable::parse('2026-11-30'));
        $this->assertSame(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], $now['months']);
        $this->assertSame(['electricity', 'water'], array_column($now['rows'], 'value'));
        $this->assertSame([0, 0, 0, 0, 100000, 120000], $now['rows'][0]['amounts']);
        $this->assertSame([0, 0, 0, 0, 100000, 160000], $now['totals']);
        $this->assertSame(260000, $now['total']);

        // Un período más antiguo que la ventana la corre hasta ese mes.
        $old = $finance->expensesByMonth($this->club, CarbonImmutable::parse('2026-06-30'));
        $this->assertSame('2026-06', end($old['months']));
        $this->assertSame(900000, $old['total']);

        $this->get(route('admin.finance.index', ['club' => $this->club->slug]))
            ->assertInertia(fn ($page) => $page->component('admin/finance/index')->has('monthly.months', 6)->where('monthly.total', 260000));
    }

    public function test_statement_details_money_in_and_out_and_matches_the_summary(): void
    {
        $service = app(ExpenseService::class);
        $this->sell(['customer_name' => '=Visita']);                                                 // 14/12: entran 3.000
        $this->sell(['user_id' => $this->player()->id, 'method' => SaleService::ON_ACCOUNT]);         // 3.000 por cobrar
        $service->create($this->club, ['category' => 'water', 'description' => 'Agua', 'amount' => 1000, 'method' => 'transfer', 'spent_on' => '2026-12-13'], $this->owner);
        $service->create($this->club, ['category' => 'rent', 'description' => 'Fuera de rango', 'amount' => 900000, 'method' => 'transfer', 'spent_on' => '2026-11-30'], $this->owner);
        [$from, $to] = [CarbonImmutable::parse('2026-12-01'), CarbonImmutable::parse('2026-12-14')];

        $s = app(FinanceService::class)->statement($this->club, $from, $to);
        $summary = app(FinanceService::class)->summary($this->club, $from, $to);
        $this->assertSame([3000, 1000, 2000], [$s['in'], $s['out'], $s['net']]);
        $this->assertSame([$summary['income']['total'], $summary['expenses']['total'], $summary['profit']['amount'], $summary['profit']['margin']], [$s['in'], $s['out'], $s['net'], $s['margin']]);
        $this->assertSame(3000, $s['pending']);
        $this->assertSame([-1000, 2000], array_column($s['evolution'], 'balance'));
        $this->assertSame(['Arriendo del local', 'Pago al personal (sueldos)', 'Luz', 'Internet'], $s['missing_expenses']); // el agua sí está
        $this->assertSame(['out', 'in'], array_column($s['movements'], 'type'));
        $this->assertSame('2026-12', app(FinanceService::class)->statement($this->club, $from->subMonths(3), $to)['evolution'][1]['key']);

        $query = ['club' => $this->club->slug, 'desde' => '2026-12-01', 'hasta' => '2026-12-14'];
        $this->get(route('admin.finance.statement', $query))->assertInertia(fn ($page) => $page->component('admin/finance/statement')
            ->where('statement.net', 2000)->where('movements_count', 2)->where('statement.movements.0.type', 'in'));
        $csv = $this->get(route('admin.finance.statement.export', $query))->assertOk()->streamedContent();
        $this->assertStringContainsString('Total;;;;;;;;3000;1000;2000', $csv);
        $this->assertStringContainsString("'=Visita", $csv);

        $this->actingAs($this->player())->get(route('admin.finance.statement', $query))->assertForbidden();
    }

    public function test_statement_without_movements(): void
    {
        $s = app(FinanceService::class)->statement($this->club, CarbonImmutable::parse('2026-01-01'), CarbonImmutable::parse('2026-01-31'));
        $this->assertSame([0, 0, 0, null, []], [$s['in'], $s['out'], $s['net'], $s['margin'], $s['movements']]);
    }
}
