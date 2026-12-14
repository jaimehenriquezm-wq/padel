<?php

namespace App\Services;

use App\Enums\CourtStatus;
use App\Enums\ReservationStatus;
use App\Enums\ReservationType;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\CoachProfile;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Reservation;
use App\Models\ReservationSeries;
use App\Models\User;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

class ReservationService
{
    public function __construct(
        protected ClubSchedule $schedule,
        protected PricingService $pricing,
        protected SanctionGuard $sanctions,
    ) {}

    /**
     * Crea una reserva.
     *
     * @param  array{court_id:int, starts_at:mixed, minutes:int, user_id?:?int, guest_name?:?string, guest_phone?:?string,
     *     type?:string, coach_id?:?int, participants?:array, discount?:int, discount_reason?:?string, price?:?int,
     *     notes?:?string, series_id?:?int, class_group_id?:?int, tournament_id?:?int, status?:string}  $data
     * @param  bool  $selfService  true cuando reserva el propio jugador (aplica políticas de anticipación y máximo)
     */
    public function create(Club $club, array $data, ?User $actor = null, bool $selfService = false): Reservation
    {
        $court = $this->court($club, (int) $data['court_id']);
        $start = CarbonImmutable::parse($data['starts_at']);
        $minutes = (int) $data['minutes'];
        $end = $start->addMinutes($minutes);
        $holder = ! empty($data['user_id']) ? User::find($data['user_id']) : null;

        if ($minutes < 30) {
            throw new BusinessRuleException('La duración mínima es de 30 minutos.');
        }
        if (! $holder && blank($data['guest_name'] ?? null)) {
            throw new BusinessRuleException('Indica el jugador titular o el nombre del invitado.');
        }
        $type = ReservationType::from($data['type'] ?? ReservationType::Normal->value);

        if ($type !== ReservationType::Tournament) {
            $this->sanctions->assertCanReserve($holder, $club->id);
            foreach ($data['participants'] ?? [] as $p) {
                if (! empty($p['user_id'])) {
                    $this->sanctions->assertCanReserve(User::find($p['user_id']), $club->id);
                }
            }
        }

        if ($selfService) {
            $this->assertSelfServicePolicies($club, $holder, $start);
        }

        $this->assertAvailable($court, $start, $end);

        $quote = $this->pricing->quote($court, $start, $minutes, $holder);
        $listPrice = isset($data['price']) && $data['price'] !== null ? (int) $data['price'] : $quote['price'];
        $discount = min($listPrice, max(0, (int) ($data['discount'] ?? 0)));
        if ($discount > 0 && blank($data['discount_reason'] ?? null)) {
            throw new BusinessRuleException('Todo descuento necesita un motivo.');
        }
        $total = $listPrice - $discount;

        $coachAmount = null;
        if (! empty($data['coach_id'])) {
            $profile = CoachProfile::withoutGlobalScopes()->where('club_id', $club->id)->where('user_id', $data['coach_id'])->first();
            $coachAmount = $profile?->amountFor($minutes, $total) ?? 0;
        }

        return DB::transaction(function () use ($club, $court, $start, $end, $data, $holder, $type, $listPrice, $discount, $total, $coachAmount, $actor) {
            $reservation = Reservation::create([
                'club_id' => $club->id,
                'court_id' => $court->id,
                'user_id' => $holder?->id,
                'guest_name' => $holder ? null : ($data['guest_name'] ?? null),
                'guest_phone' => $holder ? null : ($data['guest_phone'] ?? null),
                'type' => $type,
                'status' => $data['status'] ?? ($total === 0 ? ReservationStatus::Confirmed->value : ReservationStatus::Pending->value),
                'starts_at' => $start,
                'ends_at' => $end,
                'list_price' => $listPrice,
                'discount' => $discount,
                'discount_reason' => $data['discount_reason'] ?? null,
                'total' => $total,
                'coach_id' => $data['coach_id'] ?? null,
                'coach_amount' => $coachAmount,
                'class_group_id' => $data['class_group_id'] ?? null,
                'series_id' => $data['series_id'] ?? null,
                'tournament_id' => $data['tournament_id'] ?? null,
                'notes' => $data['notes'] ?? null,
                'created_by' => $actor?->id,
            ]);

            // En partidos el titular es el jugador 1 y los acompañantes ocupan los cupos siguientes.
            $capacity = $reservation->capacity();
            $slot = 1;
            if ($capacity) {
                $reservation->participants()->create([
                    'slot' => $slot++, 'user_id' => $holder?->id,
                    'name' => $holder ? null : ($data['guest_name'] ?? null), 'phone' => $holder ? null : ($data['guest_phone'] ?? null),
                ]);
            }
            $seen = array_filter([$holder?->id]);
            foreach ($data['participants'] ?? [] as $p) {
                if (empty($p['user_id']) && blank($p['name'] ?? null)) {
                    continue;
                }
                if (! empty($p['user_id']) && in_array((int) $p['user_id'], $seen, true)) {
                    continue;
                }
                if ($capacity && $slot > $capacity) {
                    break;
                }
                $seen[] = (int) ($p['user_id'] ?? 0);
                $reservation->participants()->create([
                    'slot' => $capacity ? $slot++ : null,
                    'user_id' => $p['user_id'] ?? null,
                    'name' => empty($p['user_id']) ? ($p['name'] ?? null) : null,
                    'phone' => $p['phone'] ?? null,
                ]);
            }

            if ($discount > 0) {
                AuditLog::record('reservation.discount', $reservation, "Descuento de {$discount}: {$reservation->discount_reason}");
            }

            return $reservation;
        });
    }

    /** Lanza excepción si la cancha no está libre en ese rango. */
    public function assertAvailable(Court $court, CarbonInterface $start, CarbonInterface $end, ?int $ignoreReservationId = null): void
    {
        if ($court->status !== CourtStatus::Active) {
            throw new BusinessRuleException("La cancha {$court->name} no está disponible ({$court->status->getLabel()}).");
        }
        $club = $court->club;
        if (! $this->schedule->isWithinHours($club, $start, $end)) {
            throw new BusinessRuleException('El horario está fuera del horario de apertura del club.');
        }

        $buffer = (int) $club->setting('buffer_minutes');
        $from = $start->copy()->subMinutes($buffer);
        $to = $end->copy()->addMinutes($buffer);

        $conflict = Reservation::withoutGlobalScopes()
            ->where('court_id', $court->id)
            ->blocking()
            ->overlapping($from, $to)
            ->when($ignoreReservationId, fn ($q) => $q->where('id', '!=', $ignoreReservationId))
            ->first();
        if ($conflict) {
            throw new BusinessRuleException(sprintf(
                'La cancha %s ya está reservada de %s a %s (%s).',
                $court->name, $conflict->starts_at->format('H:i'), $conflict->ends_at->format('H:i'), $conflict->holderName()
            ));
        }

        $block = CourtBlock::withoutGlobalScopes()->where('court_id', $court->id)
            ->where('starts_at', '<', $end)->where('ends_at', '>', $start)->first();
        if ($block) {
            throw new BusinessRuleException(sprintf(
                'La cancha %s está bloqueada de %s a %s (%s).',
                $court->name, $block->starts_at->format('H:i'), $block->ends_at->format('H:i'), $block->reason->getLabel()
            ));
        }
    }

    public function isAvailable(Court $court, CarbonInterface $start, CarbonInterface $end, ?int $ignoreReservationId = null): bool
    {
        try {
            $this->assertAvailable($court, $start, $end, $ignoreReservationId);

            return true;
        } catch (BusinessRuleException) {
            return false;
        }
    }

    public function move(Reservation $reservation, int $courtId, mixed $startsAt, ?int $minutes = null, ?User $actor = null): Reservation
    {
        if ($reservation->isCancelled()) {
            throw new BusinessRuleException('No se puede mover una reserva cancelada.');
        }
        $court = $this->court($reservation->club, $courtId);
        $start = CarbonImmutable::parse($startsAt);
        $minutes ??= $reservation->minutes();
        $end = $start->addMinutes($minutes);
        $this->assertAvailable($court, $start, $end, $reservation->id);

        $before = ['court' => $reservation->court->name, 'starts_at' => $reservation->starts_at->format('d/m H:i')];
        $reservation->update(['court_id' => $court->id, 'starts_at' => $start, 'ends_at' => $end]);
        AuditLog::record('reservation.moved', $reservation, 'Reserva movida', ['antes' => $before, 'después' => ['court' => $court->name, 'starts_at' => $start->format('d/m H:i')]]);

        return $reservation->refresh();
    }

    /** Cancela. Dentro del plazo sin cargo queda «cancelada»; fuera de plazo, «cancelada tarde» con cargo. */
    public function cancel(Reservation $reservation, ?string $reason = null, bool $waiveCharge = false, ?User $actor = null): Reservation
    {
        if ($reservation->isCancelled()) {
            return $reservation;
        }
        $club = $reservation->club;
        $hoursBefore = now()->diffInMinutes($reservation->starts_at, false) / 60;
        $late = ! $waiveCharge && $hoursBefore < (int) $club->setting('free_cancel_hours');
        $charge = $late ? (int) round($reservation->total * (int) $club->setting('late_cancel_charge_percent') / 100) : 0;

        $reservation->update([
            'status' => $late ? ReservationStatus::LateCancelled : ReservationStatus::Cancelled,
            'cancelled_at' => now(),
            'cancel_reason' => $reason,
            'cancellation_charge' => $charge,
        ]);
        AuditLog::record('reservation.cancelled', $reservation, ($late ? 'Cancelación tardía' : 'Cancelación').($reason ? ": {$reason}" : ''));

        return $reservation;
    }

    public function markPlayed(Reservation $reservation): Reservation
    {
        $reservation->update(['status' => ReservationStatus::Played]);

        return $reservation;
    }

    public function markNoShow(Reservation $reservation, ?User $actor = null): Reservation
    {
        $reservation->update(['status' => ReservationStatus::NoShow]);
        AuditLog::record('reservation.no_show', $reservation, 'No se presentó: '.$reservation->holderName());

        return $reservation;
    }

    /**
     * Crea un turno fijo semanal y sus reservas. Las fechas con choque se saltan y se informan.
     *
     * @return array{series: ReservationSeries, created: int, skipped: array<string>}
     */
    public function createSeries(Club $club, array $data, ?User $actor = null): array
    {
        $court = $this->court($club, (int) $data['court_id']);
        $from = CarbonImmutable::parse($data['starts_on']);
        $until = CarbonImmutable::parse($data['ends_on']);
        if ($until->lt($from)) {
            throw new BusinessRuleException('La fecha de término debe ser posterior al inicio.');
        }
        if ($from->diffInDays($until) > 366) {
            throw new BusinessRuleException('Un turno fijo puede durar como máximo un año.');
        }

        $series = ReservationSeries::create([
            'club_id' => $club->id,
            'court_id' => $court->id,
            'user_id' => $data['user_id'] ?? null,
            'weekday' => (int) $data['weekday'],
            'start_time' => $data['start_time'],
            'duration_minutes' => (int) $data['minutes'],
            'starts_on' => $from,
            'ends_on' => $until,
            'price' => $data['price'] ?? null,
            'notes' => $data['notes'] ?? null,
            'created_by' => $actor?->id,
        ]);

        $created = 0;
        $skipped = [];
        $date = $from;
        while ($date->isoWeekday() !== (int) $data['weekday']) {
            $date = $date->addDay();
        }
        for (; $date->lte($until); $date = $date->addWeek()) {
            $start = $date->setTimeFromTimeString($data['start_time']);
            try {
                $this->create($club, [
                    'court_id' => $court->id,
                    'starts_at' => $start,
                    'minutes' => (int) $data['minutes'],
                    'user_id' => $data['user_id'] ?? null,
                    'guest_name' => $data['guest_name'] ?? null,
                    'type' => ReservationType::Fixed->value,
                    'price' => $data['price'] ?? null,
                    'series_id' => $series->id,
                    'notes' => $data['notes'] ?? null,
                ], $actor);
                $created++;
            } catch (BusinessRuleException $e) {
                $skipped[] = $start->format('d/m/Y').': '.$e->getMessage();
            }
        }

        return ['series' => $series, 'created' => $created, 'skipped' => $skipped];
    }

    /** Cancela las reservas futuras de un turno fijo. */
    public function cancelSeries(ReservationSeries $series, ?string $reason = null): int
    {
        $count = 0;
        foreach ($series->reservations()->where('starts_at', '>', now())->get() as $r) {
            if (! $r->isCancelled()) {
                $this->cancel($r, $reason ?? 'Fin del turno fijo', waiveCharge: true);
                $count++;
            }
        }
        $series->update(['ends_on' => today()]);

        return $count;
    }

    /** Marca como jugadas las reservas confirmadas o pendientes que ya terminaron. */
    public function closeFinished(): int
    {
        return Reservation::withoutGlobalScopes()
            ->whereIn('status', [ReservationStatus::Confirmed->value, ReservationStatus::Pending->value])
            ->where('ends_at', '<', now())
            ->update(['status' => ReservationStatus::Played->value]);
    }

    protected function assertSelfServicePolicies(Club $club, ?User $holder, CarbonImmutable $start): void
    {
        if ($start->isPast()) {
            throw new BusinessRuleException('No se puede reservar en un horario que ya pasó.');
        }
        $isMember = $holder?->membershipIn($club)?->isActiveMember();
        $maxDays = (int) $club->setting($isMember ? 'member_max_advance_days' : 'max_advance_days');
        if ($start->gt(now()->addDays($maxDays)->endOfDay())) {
            throw new BusinessRuleException("Se puede reservar con un máximo de {$maxDays} días de anticipación.");
        }
        if ($holder) {
            $active = Reservation::withoutGlobalScopes()->where('club_id', $club->id)->where('user_id', $holder->id)
                ->whereIn('status', [ReservationStatus::Pending->value, ReservationStatus::Confirmed->value])
                ->where('starts_at', '>', now())->count();
            $max = (int) $club->setting('max_active_reservations');
            if ($active >= $max) {
                throw new BusinessRuleException("Ya tienes {$active} reservas activas; el máximo es {$max}.");
            }
        }
    }

    protected function court(Club $club, int $courtId): Court
    {
        $court = Court::withoutGlobalScopes()->where('club_id', $club->id)->find($courtId);
        if (! $court) {
            throw new BusinessRuleException('La cancha no existe en este club.');
        }

        return $court;
    }
}
