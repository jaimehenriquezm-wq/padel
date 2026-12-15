<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Club;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Ventas de mesón: se cobran al momento o se anotan a la cuenta del jugador. */
class SaleService
{
    /** Medio especial: no se cobra ahora, queda como deuda del jugador. */
    public const ON_ACCOUNT = 'account';

    public function __construct(protected PaymentService $payments, protected ProductService $products) {}

    /**
     * Con `product_id` la venta sale del catálogo: el concepto es el nombre del producto, el precio por defecto
     * es el del catálogo (se puede ajustar) y, si lleva stock, se descuenta.
     *
     * @param  array{concept?:?string, quantity:int, unit_price?:?int, method:string, user_id?:?int, customer_name?:?string, product_id?:?int}  $data
     */
    public function sell(Club $club, array $data, User $seller): Sale
    {
        $userId = $data['user_id'] ?? null;
        $onAccount = $data['method'] === self::ON_ACCOUNT;
        if ($onAccount && ! $userId) {
            throw new BusinessRuleException('Para anotar a la cuenta hay que elegir al jugador.');
        }
        if ($userId && ! User::find($userId)?->membershipIn($club)) {
            throw new BusinessRuleException('El jugador no pertenece al club.');
        }

        $product = null;
        if (! empty($data['product_id'])) {
            $product = Product::withoutGlobalScopes()->where('club_id', $club->id)->find($data['product_id']);
            if (! $product || ! $product->active) {
                throw new BusinessRuleException('Ese producto no está disponible para la venta.');
            }
            $data['concept'] = $product->name;
            $data['unit_price'] = isset($data['unit_price']) && $data['unit_price'] !== '' ? (int) $data['unit_price'] : $product->price;
        }
        if (trim((string) ($data['concept'] ?? '')) === '') {
            throw new BusinessRuleException('Indica qué se vendió.');
        }

        return DB::transaction(function () use ($club, $data, $seller, $userId, $onAccount, $product) {
            $sale = Sale::create([
                'club_id' => $club->id,
                'product_id' => $product?->id,
                'concept' => $data['concept'], 'quantity' => $data['quantity'], 'unit_price' => (int) ($data['unit_price'] ?? 0),
                'total' => $data['quantity'] * $data['unit_price'],
                'user_id' => $userId,
                'customer_name' => $userId ? null : (trim((string) ($data['customer_name'] ?? '')) ?: null),
                'sold_by' => $seller->id, 'sold_at' => now(),
            ]);
            if ($product) {
                $this->products->consume($product, (int) $data['quantity'], $sale, $seller);
            }
            if (! $onAccount && $sale->total > 0) {
                $this->payments->register($sale, $sale->total, $data['method'], $seller);
            }

            return $sale;
        });
    }
}
