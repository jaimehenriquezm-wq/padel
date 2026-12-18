<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Reservation;
use App\Models\Sale;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Consumos de la reserva (productos del club: bebidas, grips…) y cobro de todo junto en el mesón.
 * Cada consumo es una venta ligada a la reserva que queda por cobrar hasta que se paga.
 */
class ReservationExtrasService
{
    public function __construct(protected PaymentService $payments, protected ProductService $products, protected SaleService $sales) {}

    public function add(Reservation $reservation, int $productId, int $quantity, User $by): Sale
    {
        if ($reservation->isCancelled()) {
            throw new BusinessRuleException('La reserva está cancelada.');
        }
        $product = Product::withoutGlobalScopes()->where('club_id', $reservation->club_id)->find($productId);
        if (! $product || ! $product->active) {
            throw new BusinessRuleException('Ese producto no está disponible para la venta.');
        }

        return DB::transaction(function () use ($reservation, $product, $quantity, $by) {
            $sale = Sale::create([
                'club_id' => $reservation->club_id, 'product_id' => $product->id, 'reservation_id' => $reservation->id,
                'concept' => $product->name, 'quantity' => $quantity, 'unit_price' => (int) $product->price,
                'total' => $quantity * (int) $product->price,
                'user_id' => null, 'customer_name' => $reservation->user?->name ?? $reservation->guest_name,
                'sold_by' => $by->id, 'sold_at' => now(),
            ]);
            $this->products->consume($product, $quantity, $sale, $by);

            return $sale;
        });
    }

    /** Quita un consumo que aún no se paga (vuelve al stock). */
    public function remove(Reservation $reservation, Sale $sale, User $by): void
    {
        $this->assertBelongs($reservation, $sale);
        if ($sale->payments()->where('status', PaymentStatus::Paid->value)->exists()) {
            throw new BusinessRuleException('Este consumo ya está pagado: primero anula su pago.');
        }
        $this->sales->markVoided($sale, 'Quitado de la reserva', $by);
    }

    /** Lo que falta por cobrar de la cancha más los consumos. */
    public function totalDue(Reservation $reservation): int
    {
        return max(0, $reservation->balance()) + $this->pending($reservation)->sum(fn (Sale $s) => $s->balance());
    }

    /** Cobra de una vez el saldo de la cancha y todos los consumos pendientes. */
    public function payAll(Reservation $reservation, PaymentMethod|string $method, User $by): int
    {
        return DB::transaction(function () use ($reservation, $method, $by) {
            $total = 0;
            if (($due = $reservation->fresh()->balance()) > 0) {
                $this->payments->register($reservation, $due, $method, $by);
                $total += $due;
            }
            foreach ($this->pending($reservation) as $sale) {
                $due = $sale->balance();
                $this->payments->register($sale, $due, $method, $by);
                $total += $due;
            }
            if ($total === 0) {
                throw new BusinessRuleException('No hay nada por cobrar.');
            }

            return $total;
        });
    }

    /** Anula un pago de la cancha o de un consumo (p. ej. uno registrado dos veces). */
    public function voidPayment(Reservation $reservation, Payment $payment, ?string $reason, User $by): void
    {
        $ok = ($payment->payable_type === $reservation->getMorphClass() && (int) $payment->payable_id === $reservation->id)
            || ($payment->payable_type === (new Sale)->getMorphClass()
                && Sale::withoutGlobalScopes()->where('id', $payment->payable_id)->where('reservation_id', $reservation->id)->exists());
        abort_unless($ok, 404);
        // El consumo sigue en la cuenta (por cobrar): solo se anula el pago.
        $this->payments->refund($payment, $reason ?: 'Pago anulado', $by, voidSale: false);
    }

    /** @return Collection<int, Sale> */
    public function pending(Reservation $reservation)
    {
        return Sale::withoutGlobalScopes()->where('reservation_id', $reservation->id)->whereNull('voided_at')->get()
            ->filter(fn (Sale $s) => $s->balance() > 0)->values();
    }

    protected function assertBelongs(Reservation $reservation, Sale $sale): void
    {
        abort_unless((int) $sale->reservation_id === $reservation->id, 404);
    }
}
