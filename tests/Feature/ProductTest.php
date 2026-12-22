<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use App\Services\ClubSetupService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class ProductTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
    }

    private function url(string $path = ''): string
    {
        return "/c/{$this->club->slug}/admin{$path}";
    }

    private function product(array $data = []): Product
    {
        $this->actingAs($this->owner)->post($this->url('/productos'), [
            'name' => 'Tubo de pelotas', 'category' => 'balls', 'price' => 6500, 'cost' => 4000, 'stock' => 10, 'min_stock' => 3, ...$data,
        ])->assertSessionHasNoErrors()->assertSessionMissing('error');

        return Product::latest('id')->first();
    }

    private function sell(Product $p, int $qty, array $extra = [])
    {
        return $this->actingAs($this->owner)->post($this->url('/ventas'), ['product_id' => $p->id, 'quantity' => $qty, 'method' => 'cash', ...$extra]);
    }

    public function test_vender_del_catalogo_descuenta_stock_y_usa_su_precio(): void
    {
        $p = $this->product();
        $this->assertSame(10, $p->stock);
        $this->assertSame(1, $p->movements()->count()); // stock inicial

        $this->sell($p, 3)->assertSessionHasNoErrors()->assertSessionMissing('error');
        $sale = Sale::latest('id')->first();
        $this->assertSame('Tubo de pelotas', $sale->concept);
        $this->assertSame(6500 * 3, (int) $sale->total);
        $this->assertSame($p->id, $sale->product_id);
        $this->assertSame(7, $p->fresh()->stock);
        $this->assertSame(7, $p->movements()->first()->stock_after);

        // Precio ajustado en la caja.
        $this->sell($p, 1, ['unit_price' => 6000]);
        $this->assertSame(6000, (int) Sale::latest('id')->first()->total);
    }

    public function test_no_se_vende_mas_de_lo_que_hay(): void
    {
        $p = $this->product(['stock' => 2]);
        $this->sell($p, 3)->assertSessionHas('error', 'Solo quedan 2 de «Tubo de pelotas».');
        $this->assertSame(0, Sale::count());
        $this->assertSame(2, $p->fresh()->stock);

        $this->sell($p, 2);
        $this->assertTrue($p->fresh()->isLow());
        $this->sell($p, 1)->assertSessionHas('error');
    }

    public function test_los_arriendos_no_llevan_stock(): void
    {
        $p = $this->product(['name' => 'Arriendo de paletas', 'category' => 'rental', 'price' => 3000, 'stock' => null]);
        $this->assertFalse($p->track_stock);
        $this->sell($p, 5)->assertSessionMissing('error');
        $this->assertSame(0, $p->fresh()->stock);
        $this->assertSame(0, $p->movements()->count());
    }

    public function test_ingreso_de_mercaderia_con_gasto_y_ajuste_por_conteo(): void
    {
        $p = $this->product(['stock' => 4]);
        $this->actingAs($this->owner)->post($this->url("/productos/{$p->id}/ingreso"), [
            'quantity' => 12, 'note' => 'Factura 123', 'expense_amount' => 48000, 'expense_method' => 'transfer',
        ])->assertSessionHasNoErrors()->assertSessionMissing('error');
        $this->assertSame(16, $p->fresh()->stock);
        $expense = Expense::latest('id')->first();
        $this->assertSame(48000, (int) $expense->amount);
        $this->assertSame('stock', $expense->category->value);

        $this->actingAs($this->owner)->post($this->url("/productos/{$p->id}/ajuste"), ['counted' => 14, 'note' => 'Conteo semanal']);
        $this->assertSame(14, $p->fresh()->stock);
        $this->assertSame(-2, $p->movements()->first()->quantity);

        // Sin motivo no se ajusta.
        $this->actingAs($this->owner)->post($this->url("/productos/{$p->id}/ajuste"), ['counted' => 1, 'note' => ''])->assertSessionHasErrors('note');
    }

    public function test_producto_inactivo_o_de_otro_club_no_se_vende(): void
    {
        $p = $this->product();
        $this->actingAs($this->owner)->put($this->url("/productos/{$p->id}"), ['name' => $p->name, 'category' => 'balls', 'price' => 6500, 'active' => false]);
        $this->sell($p, 1)->assertSessionHas('error');

        $other = app(ClubSetupService::class)->create(['name' => 'Otro Club']);
        $foreign = Product::withoutGlobalScopes()->create(['club_id' => $other->id, 'name' => 'Ajeno', 'category' => 'balls', 'price' => 100, 'stock' => 5]);
        $this->sell($foreign, 1)->assertSessionHas('error');
        $this->assertSame(5, $foreign->fresh()->stock);
    }

    public function test_por_defecto_solo_el_dueno_administra_productos(): void
    {
        $reception = User::create(['name' => 'Recepción', 'email' => 'rec@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $reception, [Role::Reception->value]);
        $admin = User::create(['name' => 'Encargado', 'email' => 'enc@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $admin, [Role::Admin->value]);
        $p = $this->product();

        $this->actingAs($this->owner)->get($this->url('/productos'))->assertOk();
        foreach ([$reception, $admin] as $u) {
            $this->actingAs($u)->get($this->url('/productos'))->assertForbidden();
            $this->actingAs($u)->post($this->url('/productos'), ['name' => 'X', 'category' => 'other', 'price' => 1])->assertForbidden();
        }
        // Recepción sí vende del catálogo.
        $this->actingAs($reception)->post($this->url('/ventas'), ['product_id' => $p->id, 'quantity' => 1, 'method' => 'cash'])->assertSessionMissing('error');
        $this->assertSame(9, $p->fresh()->stock);
    }

    public function test_nombre_duplicado(): void
    {
        $this->product();
        $this->actingAs($this->owner)->post($this->url('/productos'), ['name' => 'tubo de pelotas', 'category' => 'balls', 'price' => 1])
            ->assertSessionHas('error', 'Ya existe un producto llamado «tubo de pelotas».');
    }

    public function test_staff_withdrawal_discounts_stock_and_is_summarized_by_person(): void
    {
        $p = Product::create(['club_id' => $this->club->id, 'name' => 'Bebida', 'price' => 1500, 'track_stock' => true, 'stock' => 10]);

        $this->actingAs($this->owner)->post($this->url("/productos/{$p->id}/retiro"), ['quantity' => 2, 'taken_by' => $this->owner->id, 'note' => 'turno tarde'])
            ->assertSessionHas('success');
        $this->assertSame(8, $p->fresh()->stock);

        // Alguien que no es del club no se puede anotar
        $outsider = User::create(['name' => 'Ajeno', 'email' => 'ajeno@example.com']);
        $this->actingAs($this->owner)->post($this->url("/productos/{$p->id}/retiro"), ['quantity' => 1, 'taken_by' => $outsider->id])
            ->assertSessionHas('error');
        // No se puede sacar más de lo que hay
        $this->actingAs($this->owner)->post($this->url("/productos/{$p->id}/retiro"), ['quantity' => 50, 'taken_by' => $this->owner->id])
            ->assertSessionHas('error');

        $w = $this->actingAs($this->owner)->get($this->url('/productos'))->viewData('page')['props']['withdrawals'];
        $this->assertSame(3000, $w[0]['value']);
        $this->assertSame(2, $w[0]['units']);
        $this->assertSame('2 × Bebida', $w[0]['items'][0]);
        $this->assertSame(0, Sale::withoutGlobalScopes()->count());
    }

    public function test_carrito_vende_varios_productos_con_un_solo_cobro(): void
    {
        $tubo = $this->product();
        $agua = $this->product(['name' => 'Agua', 'category' => 'drinks', 'price' => 1000, 'stock' => 20]);

        $this->actingAs($this->owner)->post($this->url('/ventas'), [
            'method' => 'cash',
            'customer_name' => 'Papá de Juanita',
            'items' => [
                ['product_id' => $tubo->id, 'quantity' => 2],
                ['product_id' => $agua->id, 'quantity' => 3],
                ['concept' => 'Grip', 'quantity' => 1, 'unit_price' => 2500],
            ],
        ])->assertSessionHasNoErrors()->assertSessionMissing('error')->assertSessionHas('success', 'Venta registrada (3 productos).');

        $this->assertSame(8, $tubo->fresh()->stock);
        $this->assertSame(17, $agua->fresh()->stock);
        $sales = Sale::orderBy('id')->get();
        $this->assertCount(3, $sales);
        $this->assertSame(['Papá de Juanita'], $sales->pluck('customer_name')->unique()->values()->all());
        $this->assertNull($sales[0]->user_id);
        $this->assertSame(3, Payment::where('payable_type', (new Sale)->getMorphClass())->count());
        $this->assertSame(6500 * 2 + 1000 * 3 + 2500, (int) Payment::where('payable_type', (new Sale)->getMorphClass())->sum('amount'));
    }

    public function test_carrito_sin_stock_no_vende_nada(): void
    {
        $tubo = $this->product(['stock' => 1]);
        $agua = $this->product(['name' => 'Agua', 'category' => 'drinks', 'price' => 1000, 'stock' => 20]);

        $this->actingAs($this->owner)->post($this->url('/ventas'), [
            'method' => 'cash',
            'items' => [
                ['product_id' => $agua->id, 'quantity' => 1],
                ['product_id' => $tubo->id, 'quantity' => 2],
            ],
        ])->assertSessionHas('error', 'Solo quedan 1 de «Tubo de pelotas».');

        $this->assertSame(0, Sale::count());
        $this->assertSame(20, $agua->fresh()->stock);
        $this->assertSame(1, $tubo->fresh()->stock);
    }

    public function test_se_vende_por_partes_del_stock_de_otro_producto(): void
    {
        $tarro = $this->product(['name' => 'Tarro de pelotas', 'price' => 8000, 'stock' => 2]);
        $cuarto = $this->product(['name' => '1/4 de tarro', 'price' => 2000, 'stock' => 0, 'stock_source_id' => $tarro->id, 'portions' => 4]);
        $this->assertFalse($cuarto->track_stock);
        $this->assertSame(8, $cuarto->availableStock());

        // El primer cuarto abre un tarro; los 3 siguientes salen del abierto.
        $this->sell($cuarto, 1)->assertSessionMissing('error');
        $this->assertSame(1, $tarro->fresh()->stock);
        $this->assertSame(3, $cuarto->fresh()->open_portions);
        $this->sell($cuarto, 3)->assertSessionMissing('error');
        $this->assertSame(1, $tarro->fresh()->stock);
        $this->assertSame(0, $cuarto->fresh()->open_portions);

        // 5 cuartos: no alcanza con el único tarro que queda.
        $this->sell($cuarto, 5)->assertSessionHas('error', 'Solo quedan 4 de «1/4 de tarro».');
        $this->sell($cuarto, 2)->assertSessionMissing('error');
        $this->assertSame(0, $tarro->fresh()->stock);
        $this->assertSame(2, $cuarto->fresh()->availableStock());

        // Al anular la venta vuelven los cuartos; completado el tarro, vuelve al stock.
        $sale = Sale::latest('id')->first();
        $this->actingAs($this->owner)->post($this->url("/ventas/{$sale->id}/anular"), ['reason' => 'Error'])->assertSessionMissing('error');
        $this->assertSame(1, $tarro->fresh()->stock);
        $this->assertSame(0, $cuarto->fresh()->open_portions);

        // Un producto por partes no puede ser origen de otro.
        $this->actingAs($this->owner)->post($this->url('/productos'), [
            'name' => 'Octavo', 'category' => 'balls', 'price' => 1000, 'stock_source_id' => $cuarto->id, 'portions' => 2,
        ])->assertSessionHas('error');
    }
}
