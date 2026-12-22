<?php

namespace App\Services;

use App\Enums\PaymentStatus;
use App\Enums\Permission;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CashRegister;
use App\Models\Club;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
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
            // Cambiar el precio del catálogo es un descuento (o un recargo): exige el permiso de descuentos.
            if ($data['unit_price'] !== (int) $product->price && ! $seller->hasPermission(Permission::ReservationsDiscount, $club)) {
                throw new BusinessRuleException('Tu perfil no permite cambiar el precio del catálogo. Vende al precio de lista o pide a un encargado.');
            }
        }
        if (trim((string) ($data['concept'] ?? '')) === '') {
            throw new BusinessRuleException('Indica qué se vendió.');
        }

        $at = $this->saleMoment($club, $data['date'] ?? null);

        return DB::transaction(function () use ($club, $data, $seller, $userId, $onAccount, $product, $at) {
            $sale = Sale::create([
                'club_id' => $club->id,
                'product_id' => $product?->id,
                'concept' => $data['concept'], 'quantity' => $data['quantity'], 'unit_price' => (int) ($data['unit_price'] ?? 0),
                'total' => $data['quantity'] * $data['unit_price'],
                'user_id' => $userId,
                'customer_name' => $userId ? null : (trim((string) ($data['customer_name'] ?? '')) ?: null),
                'sold_by' => $seller->id, 'sold_at' => $at ?? now(),
            ]);
            if ($product) {
                $this->products->consume($product, (int) $data['quantity'], $sale, $seller);
                if ($sale->unit_price !== (int) $product->price) {
                    AuditLog::record('sale.price_override', $sale, sprintf('Venta de %s a $%s (catálogo $%s)', $product->name,
                        number_format($sale->unit_price, 0, ',', '.'), number_format($product->price, 0, ',', '.')));
                }
            }
            if (! $onAccount && $sale->total > 0) {
                $payment = $this->payments->register($sale, $sale->total, $data['method'], $seller);
                if ($at) {
                    // Venta de una jornada anterior: el cobro también. Solo queda en la caja abierta si esa caja ya estaba abierta entonces.
                    $register = $payment->cash_register_id ? CashRegister::withoutGlobalScopes()->find($payment->cash_register_id) : null;
                    $payment->update(['paid_at' => $at, 'cash_register_id' => $register && $register->opened_at->lte($at) ? $register->id : null]);
                }
            }
            if ($at) {
                AuditLog::record('sale.backdated', $sale, sprintf('Venta de %s registrada con fecha %s', $sale->concept, $at->format('d/m/Y')));
            }

            return $sale;
        });
    }

    /** Días hacia atrás que se puede fechar una venta que no se alcanzó a registrar en su jornada. */
    public const MAX_BACKDATE_DAYS = 7;

    /** Momento de una venta registrada para una jornada anterior (null = ahora). */
    protected function saleMoment(Club $club, ?string $date): ?CarbonImmutable
    {
        $today = BusinessDay::today($club);
        if (! $date || $date === $today->toDateString()) {
            return null;
        }
        $day = CarbonImmutable::parse($date);
        if ($day->gt($today)) {
            throw new BusinessRuleException('No se pueden registrar ventas para un día futuro.');
        }
        if ($day->lt($today->subDays(self::MAX_BACKDATE_DAYS))) {
            throw new BusinessRuleException('Solo se pueden registrar ventas de los últimos '.self::MAX_BACKDATE_DAYS.' días.');
        }

        // Al final de esa jornada (antes del cierre), para que cuente en ese día.
        return $day->setTime(23, 59);
    }

    /**
     * Carrito: varias líneas con el mismo comprador y medio de pago. Crea una venta por línea (cada una con su
     * pago y su movimiento de stock); si una falla, no queda ninguna.
     *
     * @param  array<int, array{product_id?:?int, concept?:?string, quantity:int, unit_price?:?int}>  $items
     * @param  array{method:string, user_id?:?int, customer_name?:?string, date?:?string}  $buyer
     * @return array<int, Sale>
     */
    public function sellMany(Club $club, array $items, array $buyer, User $seller): array
    {
        if (! $items) {
            throw new BusinessRuleException('Agrega al menos un producto.');
        }

        return DB::transaction(fn () => array_map(fn (array $item) => $this->sell($club, $item + $buyer, $seller), array_values($items)));
    }

    /** Anula una venta: reembolsa sus pagos vigentes, deja de ser deuda y devuelve el stock. */
    public function void(Sale $sale, string $reason, ?User $by = null): Sale
    {
        if ($sale->isVoided()) {
            throw new BusinessRuleException('Esta venta ya está anulada.');
        }

        return DB::transaction(function () use ($sale, $reason, $by) {
            foreach ($sale->payments()->where('status', PaymentStatus::Paid->value)->get() as $payment) {
                $this->payments->refund($payment, $reason, $by, voidSale: false);
            }

            return $this->markVoided($sale->fresh(), $reason, $by);
        });
    }

    /** Marca la venta como anulada y devuelve las unidades al stock (sin tocar sus pagos). */
    public function markVoided(Sale $sale, string $reason, ?User $by = null): Sale
    {
        if ($sale->isVoided()) {
            return $sale;
        }
        $sale->update(['voided_at' => now(), 'voided_by' => $by?->id ?? auth()->id(), 'void_reason' => $reason]);
        if ($sale->product_id && ($product = Product::withoutGlobalScopes()->find($sale->product_id))) {
            $this->products->restoreFromSale($product, $sale, $by);
        }
        AuditLog::record('sale.voided', $sale, "Venta anulada: {$sale->quantity} × {$sale->concept} (\$".number_format($sale->total, 0, ',', '.').") · {$reason}");

        return $sale;
    }
}
