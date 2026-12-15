<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\PaymentMethod;
use App\Enums\Permission;
use App\Enums\ProductCategory;
use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Sale;
use App\Models\StockMovement;
use App\Services\ProductService;
use App\Support\CurrentClub;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Catálogo de productos y stock. */
class ProductController extends Controller
{
    public function __construct(protected CurrentClub $current, protected ProductService $products) {}

    public function index(Request $request)
    {
        $club = $this->current->get();
        $since = now()->subDays(30);
        // Las ventas anuladas devuelven sus unidades (movimiento «void»): se descuentan de lo vendido.
        $sold = StockMovement::whereIn('type', ['sale', 'void'])->where('created_at', '>=', $since)
            ->selectRaw('product_id, -SUM(quantity) as units')->groupBy('product_id')->pluck('units', 'product_id');
        // Productos sin stock (arriendos) se cuentan por sus ventas.
        $soldNoStock = Sale::whereNotNull('product_id')->whereNull('voided_at')->where('sold_at', '>=', $since)
            ->selectRaw('product_id, SUM(quantity) as units')->groupBy('product_id')->pluck('units', 'product_id');

        $list = Product::orderByDesc('active')->orderBy('category')->orderBy('name')->get();
        $user = $request->user();

        return Inertia::render('admin/products/index', [
            'products' => $list->map(fn (Product $p) => [
                'id' => $p->id, 'name' => $p->name,
                'category' => $p->category->value, 'category_label' => $p->category->getLabel(),
                'price' => $p->price, 'cost' => $p->cost, 'track_stock' => $p->track_stock, 'stock' => $p->stock,
                'min_stock' => $p->min_stock, 'active' => $p->active, 'low' => $p->active && $p->isLow(),
                'sold_30' => (int) ($p->track_stock ? ($sold[$p->id] ?? 0) : ($soldNoStock[$p->id] ?? 0)),
            ]),
            'stats' => [
                'active' => $list->where('active', true)->count(),
                'low' => $list->filter(fn ($p) => $p->active && $p->isLow())->count(),
                // Valor del inventario a precio de venta (y a costo cuando se conoce).
                'stock_value' => (int) $list->where('track_stock', true)->sum(fn ($p) => max(0, $p->stock) * $p->price),
                'stock_cost' => (int) $list->where('track_stock', true)->sum(fn ($p) => max(0, $p->stock) * (int) $p->cost),
            ],
            'categories' => ProductCategory::optionList(),
            'methods' => collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)
                ->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values(),
            'can' => [
                'manage' => $user->hasPermission(Permission::ProductsManage, $club),
                'restock' => $user->hasPermission(Permission::ProductsRestock, $club) || $user->hasPermission(Permission::ProductsManage, $club),
            ],
        ]);
    }

    public function movements(Product $product)
    {
        return response()->json($product->movements()->with('user')->limit(50)->get()->map(fn (StockMovement $m) => [
            'id' => $m->id, 'type' => $m->type->getLabel(), 'color' => $m->type->getColor(), 'quantity' => $m->quantity,
            'stock_after' => $m->stock_after, 'note' => $m->note, 'user' => $m->user?->name,
            'at' => $m->created_at->format('d/m/Y H:i'),
        ]));
    }

    public function store(Request $request)
    {
        $this->products->save($this->current->get(), $this->validated($request, true), $request->user());

        return back()->with('success', 'Producto creado.');
    }

    public function update(Request $request, Product $product)
    {
        $this->products->save($this->current->get(), $this->validated($request), $request->user(), $product);

        return back()->with('success', 'Producto actualizado.');
    }

    public function restock(Request $request, Product $product)
    {
        $data = $request->validate([
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'note' => ['nullable', 'string', 'max:255'],
            'expense_amount' => ['nullable', 'integer', 'min:1'],
            'expense_method' => ['nullable', Rule::enum(PaymentMethod::class)],
        ]);
        $movement = $this->products->restock($product, $data, $request->user());

        return back()->with('success', "Ingresaron {$data['quantity']} × {$product->name}. Quedan {$movement->stock_after}."
            .(! empty($data['expense_amount']) ? ' La compra quedó registrada como gasto.' : ''));
    }

    public function adjust(Request $request, Product $product)
    {
        $data = $request->validate([
            'counted' => ['required', 'integer', 'min:0', 'max:100000'],
            'note' => ['required', 'string', 'max:255'],
        ]);
        $movement = $this->products->adjust($product, $data['counted'], $data['note'], $request->user());

        return back()->with('success', $movement ? "Inventario de {$product->name} ajustado a {$data['counted']}." : 'El conteo coincide: no hubo cambios.');
    }

    protected function validated(Request $request, bool $creating = false): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'category' => ['required', Rule::enum(ProductCategory::class)],
            'price' => ['required', 'integer', 'min:0', 'max:10000000'],
            'cost' => ['nullable', 'integer', 'min:0', 'max:10000000'],
            'track_stock' => ['boolean'],
            'min_stock' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'active' => ['boolean'],
            ...($creating ? ['stock' => ['nullable', 'integer', 'min:0', 'max:100000']] : []),
        ]);
    }
}
