<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Reservation;
use App\Models\ReservationParticipant;
use App\Models\Sale;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Consumos (productos del club: bebidas, grips…) anotados a una reserva o a una inscripción de torneo,
 * y a un jugador en particular. Cada consumo es una venta que queda por cobrar hasta que se paga.
 * Si el jugador tiene cuenta en el club, la venta queda a su nombre (también aparece en su cuenta).
 */
class ReservationExtrasService
{
    public function __construct(protected PaymentService $payments, protected ProductService $products, protected SaleService $sales, protected MatchPlayersService $players) {}

    // ── Reservas ──────────────────────────────────────────────────────────

    public function add(Reservation $reservation, int $productId, int $quantity, User $by, ?int $participantId = null): Sale
    {
        if ($reservation->isCancelled()) {
            throw new BusinessRuleException('La reserva está cancelada.');
        }
        $participant = null;
        if ($participantId) {
            $participant = ReservationParticipant::where('reservation_id', $reservation->id)->find($participantId);
            if (! $participant) {
                throw new BusinessRuleException('Ese jugador no está en la reserva.');
            }
        }

        return $this->createSale($reservation->club_id, $productId, $quantity, $by, [
            'reservation_id' => $reservation->id,
            'reservation_participant_id' => $participant?->id,
            'user_id' => $participant?->user_id,
            'customer_name' => $participant?->displayName() ?? $reservation->user?->name ?? $reservation->guest_name,
        ]);
    }

    /** Quita un consumo que aún no se paga (vuelve al stock). */
    public function remove(Reservation $reservation, Sale $sale, User $by): void
    {
        abort_unless((int) $sale->reservation_id === $reservation->id, 404);
        $this->removeSale($sale, $by);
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
            $total += $this->paySales($this->pending($reservation), $method, $by);
            if ($total === 0) {
                throw new BusinessRuleException('No hay nada por cobrar.');
            }

            return $total;
        });
    }

    /** Cobra a un jugador su parte de la cancha y sus consumos. */
    public function payPlayer(Reservation $reservation, int $slot, PaymentMethod|string $method, User $by): int
    {
        return DB::transaction(function () use ($reservation, $slot, $method, $by) {
            $info = collect($this->players->slots($reservation->load('participants')))->firstWhere('slot', $slot);
            if (! $info || ! $info['participant']) {
                throw new BusinessRuleException('Primero indica quién juega en ese cupo.');
            }
            $total = 0;
            if ($info['balance'] > 0) {
                $this->players->pay($reservation, $slot, $info['balance'], $method, $by);
                $total += $info['balance'];
            }
            $total += $this->paySales($this->pending($reservation)->where('reservation_participant_id', $info['participant']->id), $method, $by);
            if ($total === 0) {
                throw new BusinessRuleException("{$info['participant']->displayName()} no debe nada.");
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

    /** @return Collection<int, Sale> consumos vigentes de la reserva */
    public function extras(Reservation $reservation): Collection
    {
        return Sale::withoutGlobalScopes()->where('reservation_id', $reservation->id)->whereNull('voided_at')->orderBy('id')->get();
    }

    /** @return Collection<int, Sale> */
    public function pending(Reservation $reservation): Collection
    {
        return $this->extras($reservation)->filter(fn (Sale $s) => $s->balance() > 0)->values();
    }

    // ── Torneos ───────────────────────────────────────────────────────────

    /** Anota un consumo a un jugador de la inscripción (1 o 2). */
    public function addToRegistration(TournamentRegistration $registration, int $productId, int $quantity, int $player, User $by): Sale
    {
        $user = $player === 2 ? $registration->player2 : $registration->player1;
        if (! $user) {
            throw new BusinessRuleException('Esa pareja no tiene segundo jugador.');
        }

        return $this->createSale($registration->club_id, $productId, $quantity, $by, [
            'tournament_registration_id' => $registration->id,
            'user_id' => $user->id,
            'customer_name' => $user->name,
        ]);
    }

    public function removeFromRegistration(TournamentRegistration $registration, Sale $sale, User $by): void
    {
        abort_unless((int) $sale->tournament_registration_id === $registration->id, 404);
        $this->removeSale($sale, $by);
    }

    /** Cobra los consumos pendientes de la pareja (de uno de los jugadores, o de ambos). */
    public function payRegistrationExtras(TournamentRegistration $registration, PaymentMethod|string $method, User $by, ?int $userId = null): int
    {
        return DB::transaction(function () use ($registration, $method, $by, $userId) {
            $pending = Sale::withoutGlobalScopes()->where('tournament_registration_id', $registration->id)->whereNull('voided_at')
                ->when($userId, fn ($q) => $q->where('user_id', $userId))->get()->filter(fn (Sale $s) => $s->balance() > 0);
            $total = $this->paySales($pending, $method, $by);
            if ($total === 0) {
                throw new BusinessRuleException('No hay consumos por cobrar.');
            }

            return $total;
        });
    }

    /** Anula los pagos de un consumo del torneo: vuelve a quedar por cobrar. */
    public function voidRegistrationExtraPayment(TournamentRegistration $registration, Sale $sale, User $by): void
    {
        abort_unless((int) $sale->tournament_registration_id === $registration->id, 404);
        $paid = $sale->payments()->where('status', PaymentStatus::Paid->value)->get();
        if ($paid->isEmpty()) {
            throw new BusinessRuleException('Ese consumo no tiene pagos.');
        }
        DB::transaction(fn () => $paid->each(fn (Payment $p) => $this->payments->refund($p, 'Pago anulado', $by, voidSale: false)));
    }

    // ── Comunes ───────────────────────────────────────────────────────────

    protected function createSale(int $clubId, int $productId, int $quantity, User $by, array $links): Sale
    {
        $product = Product::withoutGlobalScopes()->where('club_id', $clubId)->find($productId);
        if (! $product || ! $product->active) {
            throw new BusinessRuleException('Ese producto no está disponible para la venta.');
        }

        return DB::transaction(function () use ($clubId, $product, $quantity, $by, $links) {
            $sale = Sale::create($links + [
                'club_id' => $clubId, 'product_id' => $product->id,
                'concept' => $product->name, 'quantity' => $quantity, 'unit_price' => (int) $product->price,
                'total' => $quantity * (int) $product->price,
                'sold_by' => $by->id, 'sold_at' => now(),
            ]);
            $this->products->consume($product, $quantity, $sale, $by);

            return $sale;
        });
    }

    protected function removeSale(Sale $sale, User $by): void
    {
        if ($sale->payments()->where('status', PaymentStatus::Paid->value)->exists()) {
            throw new BusinessRuleException('Este consumo ya está pagado: primero anula su pago.');
        }
        $this->sales->markVoided($sale, 'Consumo quitado', $by);
    }

    /** @param  iterable<Sale>  $sales */
    protected function paySales(iterable $sales, PaymentMethod|string $method, User $by): int
    {
        $total = 0;
        foreach ($sales as $sale) {
            $due = $sale->balance();
            if ($due > 0) {
                $this->payments->register($sale, $due, $method, $by);
                $total += $due;
            }
        }

        return $total;
    }
}
