<?php

namespace App\Services;

use App\Enums\ExpenseCategory;
use App\Enums\ProductCategory;
use App\Enums\StockMovementType;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Product;
use App\Models\Sale;
use App\Models\StockMovement;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Catálogo de productos y stock. Todo cambio de stock deja un movimiento con el saldo resultante,
 * así el historial explica siempre cuántas unidades hay.
 */
class ProductService
{
    public function __construct(protected ExpenseService $expenses) {}

    /**
     * @param  array{name:string, category:string, price:int, cost?:?int, track_stock?:bool, min_stock?:?int, active?:bool, stock?:?int}  $data
     */
    public function save(Club $club, array $data, User $by, ?Product $product = null): Product
    {
        $name = trim($data['name']);
        $duplicate = Product::withoutGlobalScopes()->where('club_id', $club->id)->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->when($product, fn ($q) => $q->whereKeyNot($product->id))->exists();
        if ($duplicate) {
            throw new BusinessRuleException("Ya existe un producto llamado «{$name}».");
        }

        $category = ProductCategory::from($data['category']);
        $fields = [
            'name' => $name,
            'category' => $category,
            'price' => (int) $data['price'],
            'cost' => isset($data['cost']) && $data['cost'] !== '' ? (int) $data['cost'] : null,
            'track_stock' => (bool) ($data['track_stock'] ?? $category->tracksStockByDefault()),
            'min_stock' => isset($data['min_stock']) && $data['min_stock'] !== '' ? (int) $data['min_stock'] : null,
            'active' => (bool) ($data['active'] ?? true),
            ...$this->portionFields($club, $data, $product),
        ];

        return DB::transaction(function () use ($club, $fields, $data, $by, $product) {
            if ($product) {
                $before = $product->only(['name', 'price', 'track_stock', 'active']);
                $product->update($fields);
                AuditLog::record('product.updated', $product, "Producto {$product->name}", ['antes' => $before]);

                return $product;
            }

            $product = Product::create(['club_id' => $club->id, ...$fields]);
            // Stock inicial: queda como un ajuste, para que el historial parta desde el conteo real.
            $initial = (int) ($data['stock'] ?? 0);
            if ($product->track_stock && $initial > 0) {
                $this->move($product, StockMovementType::Adjustment, $initial, $by, 'Stock inicial');
            }
            AuditLog::record('product.created', $product, "Producto {$product->name} a ".number_format($product->price, 0, ',', '.'));

            return $product;
        });
    }

    /**
     * Venta por partes: el producto descuenta del stock de otro (p. ej. 4 «1/4 de tarro» = 1 tarro).
     * Un producto por partes no lleva stock propio.
     */
    protected function portionFields(Club $club, array $data, ?Product $product): array
    {
        $sourceId = ! empty($data['stock_source_id']) ? (int) $data['stock_source_id'] : null;
        if (! $sourceId) {
            return ['stock_source_id' => null, 'portions' => null, 'open_portions' => 0];
        }
        $source = Product::withoutGlobalScopes()->where('club_id', $club->id)->find($sourceId);
        if (! $source || ($product && $source->id === $product->id)) {
            throw new BusinessRuleException('Elige otro producto como origen del stock.');
        }
        if ($source->stock_source_id) {
            throw new BusinessRuleException("«{$source->name}» también se vende por partes: elige el producto entero.");
        }
        if (! $source->track_stock) {
            throw new BusinessRuleException("«{$source->name}» no lleva control de stock.");
        }
        if ($product && Product::withoutGlobalScopes()->where('stock_source_id', $product->id)->exists()) {
            throw new BusinessRuleException("Otros productos se venden por partes de «{$product->name}»: no puede salir de otro.");
        }
        $portions = (int) ($data['portions'] ?? 0);
        if ($portions < 2) {
            throw new BusinessRuleException('Indica en cuántas partes se divide (por ejemplo 4).');
        }
        $keepOpen = $product && $product->stock_source_id === $source->id && (int) $product->portions === $portions;

        return [
            'stock_source_id' => $source->id, 'portions' => $portions, 'track_stock' => false,
            'open_portions' => $keepOpen ? (int) $product->open_portions : 0,
        ];
    }

    /**
     * Ingreso de mercadería. Si se indica el monto pagado, se registra también como gasto (categoría Mercadería).
     *
     * @param  array{quantity:int, note?:?string, expense_amount?:?int, expense_method?:?string}  $data
     */
    public function restock(Product $product, array $data, User $by): StockMovement
    {
        if (! $product->track_stock) {
            throw new BusinessRuleException("«{$product->name}» no lleva control de stock.");
        }
        $qty = (int) $data['quantity'];
        if ($qty < 1) {
            throw new BusinessRuleException('Indica cuántas unidades ingresan.');
        }

        return DB::transaction(function () use ($product, $data, $qty, $by) {
            $expense = null;
            if (! empty($data['expense_amount'])) {
                $expense = $this->expenses->create($product->club, [
                    'category' => ExpenseCategory::Stock->value,
                    'description' => "Compra de {$qty} × {$product->name}",
                    'amount' => (int) $data['expense_amount'],
                    'method' => $data['expense_method'] ?? 'transfer',
                ], $by, fromCash: false);
            }
            $movement = $this->move($product, StockMovementType::Restock, $qty, $by, $data['note'] ?? null, expenseId: $expense?->id);
            AuditLog::record('product.restock', $product, "Ingreso de {$qty} × {$product->name} (quedan {$movement->stock_after})");

            return $movement;
        });
    }

    /** Conteo físico: fija el stock al número contado y deja la diferencia como ajuste. */
    public function adjust(Product $product, int $counted, string $note, User $by): ?StockMovement
    {
        if (! $product->track_stock) {
            throw new BusinessRuleException("«{$product->name}» no lleva control de stock.");
        }
        if ($counted < 0) {
            throw new BusinessRuleException('El conteo no puede ser negativo.');
        }
        if (trim($note) === '') {
            throw new BusinessRuleException('Indica el motivo del ajuste (por ejemplo «conteo semanal» o «producto dañado»).');
        }

        return DB::transaction(function () use ($product, $counted, $note, $by) {
            $current = Product::withoutGlobalScopes()->lockForUpdate()->findOrFail($product->id)->stock;
            $diff = $counted - $current;
            if ($diff === 0) {
                return null;
            }
            $movement = $this->move($product, StockMovementType::Adjustment, $diff, $by, $note);
            AuditLog::record('product.adjust', $product, "Ajuste de {$product->name}: de {$current} a {$counted} ({$note})");

            return $movement;
        });
    }

    /**
     * Retiro del equipo: alguien del club saca un producto sin pagarlo (p. ej. una bebida).
     * Descuenta el stock y queda a nombre de quien lo sacó, para controlarlo después.
     */
    public function withdraw(Product $product, int $quantity, User $takenBy, ?string $note, User $by): StockMovement
    {
        if (! $product->track_stock) {
            throw new BusinessRuleException("«{$product->name}» no lleva control de stock.");
        }

        return DB::transaction(function () use ($product, $quantity, $takenBy, $note, $by) {
            $stock = Product::withoutGlobalScopes()->lockForUpdate()->findOrFail($product->id)->stock;
            if ($stock < $quantity) {
                throw new BusinessRuleException($stock > 0 ? "Solo quedan {$stock} de «{$product->name}»." : "«{$product->name}» está agotado.");
            }
            $movement = $this->move($product, StockMovementType::Internal, -$quantity, $by, $note ?: null);
            $movement->update(['taken_by' => $takenBy->id]);
            AuditLog::record('product.withdraw', $product, "{$takenBy->name} retiró {$quantity} × {$product->name}".($note ? " ({$note})" : ''));

            return $movement;
        });
    }

    /** Descuenta lo vendido. Se llama dentro de la transacción de la venta. */
    public function consume(Product $product, int $quantity, Sale $sale, User $by): void
    {
        if ($product->sellsByPortions()) {
            $this->consumePortions($product, $quantity, $sale, $by);

            return;
        }
        if (! $product->track_stock) {
            return;
        }
        $stock = Product::withoutGlobalScopes()->lockForUpdate()->findOrFail($product->id)->stock;
        if ($stock < $quantity) {
            throw new BusinessRuleException($stock > 0
                ? "Solo quedan {$stock} de «{$product->name}»."
                : "«{$product->name}» está agotado. Si llegó mercadería, ingrésala en Productos.");
        }
        $this->move($product, StockMovementType::Sale, -$quantity, $by, null, saleId: $sale->id);
    }

    /** Devuelve al stock lo de una venta anulada (movimiento «Venta anulada»). */
    public function restoreFromSale(Product $product, Sale $sale, ?User $by = null): ?StockMovement
    {
        if ($product->sellsByPortions()) {
            return $this->restorePortions($product, (int) $sale->quantity, $sale, $by);
        }
        if (! $product->track_stock) {
            return null;
        }

        return $this->move($product, StockMovementType::Void, (int) $sale->quantity, $by, 'Anulación de venta', saleId: $sale->id);
    }

    /** Usa primero lo que queda del abierto; si falta, abre unidades del producto de origen. */
    protected function consumePortions(Product $product, int $quantity, Sale $sale, User $by): void
    {
        $part = Product::withoutGlobalScopes()->lockForUpdate()->findOrFail($product->id);
        $source = Product::withoutGlobalScopes()->lockForUpdate()->find($part->stock_source_id);
        if (! $source?->track_stock) {
            return;
        }
        $per = (int) $part->portions;
        $open = (int) $part->open_portions;
        $toOpen = (int) ceil(max(0, $quantity - $open) / $per);
        if ($toOpen > max(0, $source->stock)) {
            $left = $open + max(0, $source->stock) * $per;
            throw new BusinessRuleException($left > 0
                ? "Solo quedan {$left} de «{$product->name}»."
                : "«{$product->name}» está agotado: no quedan «{$source->name}». Si llegó mercadería, ingrésala en Productos.");
        }
        if ($toOpen > 0) {
            $this->move($source, StockMovementType::Sale, -$toOpen, $by, "Se abrió para vender {$product->name}", saleId: $sale->id);
        }
        $part->update(['open_portions' => $open + $toOpen * $per - $quantity]);
        $product->open_portions = $part->open_portions;
    }

    /** Devuelve las partes; cada vez que se completa una unidad entera, vuelve al stock del origen. */
    protected function restorePortions(Product $product, int $quantity, Sale $sale, ?User $by): ?StockMovement
    {
        $part = Product::withoutGlobalScopes()->lockForUpdate()->findOrFail($product->id);
        $source = Product::withoutGlobalScopes()->lockForUpdate()->find($part->stock_source_id);
        if (! $source?->track_stock) {
            return null;
        }
        $per = (int) $part->portions;
        $open = (int) $part->open_portions + $quantity;
        $whole = intdiv($open, $per);
        $part->update(['open_portions' => $open - $whole * $per]);
        $product->open_portions = $part->open_portions;

        return $whole > 0
            ? $this->move($source, StockMovementType::Void, $whole, $by, "Anulación de venta de {$product->name}", saleId: $sale->id)
            : null;
    }

    protected function move(Product $product, StockMovementType $type, int $quantity, ?User $by, ?string $note, ?int $saleId = null, ?int $expenseId = null): StockMovement
    {
        $locked = Product::withoutGlobalScopes()->lockForUpdate()->findOrFail($product->id);
        $locked->stock += $quantity;
        $locked->save();
        $product->stock = $locked->stock;

        return StockMovement::create([
            'club_id' => $product->club_id, 'product_id' => $product->id, 'type' => $type,
            'quantity' => $quantity, 'stock_after' => $locked->stock,
            'sale_id' => $saleId, 'expense_id' => $expenseId, 'user_id' => $by?->id ?? auth()->id(), 'note' => $note,
        ]);
    }
}
