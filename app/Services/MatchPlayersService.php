<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\ReservationParticipant;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Jugadores de la cancha: cada reserva de partido tiene cupos (4 en dobles).
 * El jugador 1 es el titular. Cada cupo paga su parte, puede tener descuento propio
 * y los cupos vacíos muestran cuántos faltan para armar el partido.
 */
class MatchPlayersService
{
    public function __construct(protected SanctionGuard $sanctions, protected PaymentService $payments) {}

    /**
     * Cupos con lo que corresponde pagar a cada uno.
     *
     * @return array<int, array{slot:int, participant:?ReservationParticipant, base:int, discount:int, due:int, paid:int, covered:int, balance:int}>|null
     */
    public function slots(Reservation $r): ?array
    {
        $n = $r->capacity();
        if (! $n || $r->isCancelled()) {
            return null;
        }
        $bySlot = $r->participants->whereNotNull('slot')->keyBy('slot');
        $playerDiscounts = (int) $bySlot->sum('discount');
        // Lo que no es descuento de un jugador (p. ej. un descuento a toda la reserva) se reparte entre todos.
        $pool = max(0, (int) $r->list_price - max(0, (int) $r->discount - $playerDiscounts));
        $base = intdiv($pool, $n);
        $extra = $pool - $base * $n;

        // Pagos hechos a la reserva completa (no a un jugador): cubren los cupos en orden.
        $general = max(0, (int) $r->paid - (int) $bySlot->sum('paid'));

        $out = [];
        for ($i = 1; $i <= $n; $i++) {
            $p = $bySlot->get($i);
            $share = $base + ($i <= $extra ? 1 : 0);
            $discount = min($share, (int) ($p?->discount ?? 0));
            $paid = (int) ($p?->paid ?? 0);
            $balance = max(0, $share - $discount - $paid);
            $covered = min($balance, $general);
            $general -= $covered;
            $out[] = ['slot' => $i, 'participant' => $p, 'base' => $share, 'discount' => $discount, 'due' => $share - $discount,
                'paid' => $paid, 'covered' => $covered, 'balance' => $balance - $covered];
        }

        return $out;
    }

    /** Pone (o cambia) al jugador de un cupo. El cupo 1 es el titular de la reserva. */
    public function setPlayer(Reservation $r, int $slot, array $data, ?User $actor = null): ReservationParticipant
    {
        $this->assertSlot($r, $slot);
        $user = ! empty($data['user_id']) ? User::find($data['user_id']) : null;
        $name = trim((string) ($data['name'] ?? ''));
        if (! $user && $name === '') {
            throw new BusinessRuleException('Elige un jugador del club o escribe el nombre del invitado.');
        }
        if ($user) {
            if (! $user->membershipIn($r->club)) {
                throw new BusinessRuleException("{$user->name} no es jugador del club.");
            }
            $this->sanctions->assertCanReserve($user, $r->club_id);
            $dup = $r->participants()->where('user_id', $user->id)->where('slot', '!=', $slot)->exists();
            if ($dup) {
                throw new BusinessRuleException("{$user->name} ya está en esta cancha.");
            }
        }

        return DB::transaction(function () use ($r, $slot, $user, $name, $data) {
            $p = $r->participants()->firstOrNew(['slot' => $slot]);
            $p->fill(['user_id' => $user?->id, 'name' => $user ? null : $name, 'phone' => $user ? null : ($data['phone'] ?? null)])->save();
            if ($slot === 1) {
                $r->update(['user_id' => $user?->id, 'guest_name' => $user ? null : $name, 'guest_phone' => $user ? null : ($data['phone'] ?? null)]);
            }
            $r->unsetRelation('participants');

            return $p;
        });
    }

    /** Libera un cupo (no el del titular ni uno que ya tiene pagos). */
    public function clearPlayer(Reservation $r, int $slot): void
    {
        $this->assertSlot($r, $slot);
        if ($slot === 1) {
            throw new BusinessRuleException('El jugador 1 es el titular: cámbialo por otro en vez de quitarlo.');
        }
        $p = $r->participants()->where('slot', $slot)->first();
        if (! $p) {
            return;
        }
        if ($p->paid > 0) {
            throw new BusinessRuleException("{$p->displayName()} ya pagó: reembolsa su pago antes de quitarlo de la cancha.");
        }
        DB::transaction(function () use ($r, $p) {
            $discount = $p->discount;
            $p->delete();
            if ($discount > 0) {
                $this->applyTotals($r->fresh(), -$discount);
            }
        });
        $r->unsetRelation('participants');
    }

    /** Descuento (o invitación) para un jugador. Necesita motivo y no puede superar su parte. */
    public function setDiscount(Reservation $r, int $slot, int $amount, ?string $reason, ?User $actor = null): void
    {
        $this->assertSlot($r, $slot);
        $p = $r->participants()->where('slot', $slot)->first();
        if (! $p) {
            throw new BusinessRuleException('Primero indica quién juega en ese cupo.');
        }
        $info = collect($this->slots($r->load('participants')))->firstWhere('slot', $slot);
        $amount = max(0, $amount);
        if ($amount > $info['base']) {
            throw new BusinessRuleException('El descuento no puede superar la parte del jugador ('.$this->money($info['base']).').');
        }
        if ($amount > 0 && blank($reason)) {
            throw new BusinessRuleException('Todo descuento necesita un motivo.');
        }
        if ($amount > 0 && $info['paid'] > $info['base'] - $amount) {
            throw new BusinessRuleException("{$p->displayName()} ya pagó {$this->money($info['paid'])}: el descuento dejaría un saldo a favor.");
        }
        DB::transaction(function () use ($r, $p, $amount, $reason) {
            $delta = $amount - $p->discount;
            $p->update(['discount' => $amount, 'discount_reason' => $amount > 0 ? $reason : null]);
            $this->applyTotals($r, $delta);
            AuditLog::record('reservation.discount', $r, $amount > 0
                ? "Descuento de {$this->money($amount)} a {$p->displayName()}: {$reason}"
                : "Sin descuento para {$p->displayName()}");
        });
        $r->unsetRelation('participants');
    }

    /** Cobra la parte de un jugador. */
    public function pay(Reservation $r, int $slot, int $amount, PaymentMethod|string $method, ?User $receiver = null): Payment
    {
        $this->assertSlot($r, $slot);
        $info = collect($this->slots($r->load('participants')))->firstWhere('slot', $slot);
        if (! $info['participant']) {
            throw new BusinessRuleException('Primero indica quién juega en ese cupo.');
        }
        if ($amount > $info['balance']) {
            throw new BusinessRuleException("{$info['participant']->displayName()} debe {$this->money($info['balance'])}; no se puede cobrar más.");
        }

        return $this->payments->register($r, $amount, $method, $receiver, null, false, $info['participant']);
    }

    /** Partidos por armar: reservas con cupos libres. */
    public function missing(Reservation $r): int
    {
        $n = $r->capacity();

        return $n ? max(0, $n - $r->participants->whereNotNull('slot')->count()) : 0;
    }

    protected function applyTotals(Reservation $r, int $delta): void
    {
        $discount = max(0, (int) $r->discount + $delta);
        $total = max(0, (int) $r->list_price - $discount);
        if ($total < (int) $r->paid) {
            throw new BusinessRuleException('Con ese descuento lo pagado superaría el total de la reserva.');
        }
        $r->update(['discount' => $discount, 'total' => $total]);
    }

    protected function assertSlot(Reservation $r, int $slot): void
    {
        $n = $r->capacity();
        if (! $n) {
            throw new BusinessRuleException('Esta reserva no lleva jugadores por cupo.');
        }
        if ($r->isCancelled()) {
            throw new BusinessRuleException('La reserva está cancelada.');
        }
        if ($slot < 1 || $slot > $n) {
            throw new BusinessRuleException("La cancha tiene {$n} cupos.");
        }
    }

    protected function money(int $v): string
    {
        return '$'.number_format($v, 0, ',', '.');
    }
}
