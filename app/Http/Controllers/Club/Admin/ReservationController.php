<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\PaymentMethod;
use App\Enums\Permission;
use App\Enums\ReservationStatus;
use App\Enums\ReservationType;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Reservation;
use App\Models\ReservationSeries;
use App\Models\Sale;
use App\Models\User;
use App\Notifications\ReservationNotification;
use App\Services\ClubSchedule;
use App\Services\MatchPlayersService;
use App\Services\PaymentService;
use App\Services\PricingService;
use App\Services\ReservationExtrasService;
use App\Services\ReservationService;
use App\Support\CurrentClub;
use App\Support\Money;
use App\Support\PersonName;
use App\Support\Present;
use App\Support\SafeDate;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Inertia\Inertia;

class ReservationController extends Controller
{
    public function __construct(protected ReservationService $service, protected CurrentClub $current, protected MatchPlayersService $players) {}

    /** Grilla del día: canchas en columnas, horas en filas. */
    public function grid(Request $request, ClubSchedule $schedule)
    {
        $club = $this->current->get();
        $date = SafeDate::parse($request->query('fecha'));
        $hours = $schedule->hoursFor($club, $date);
        // La jornada incluye la madrugada siguiente si el club cierra después de medianoche.
        [$from, $to] = $schedule->dayRange($club, $date);
        $courts = Court::active()->ordered()->get();

        $reservations = Reservation::with(['court', 'user', 'coach', 'participants', 'creator'])
            ->where('starts_at', '>=', $from)->where('starts_at', '<', $to)
            ->whereNotIn('status', ['cancelled', 'late_cancelled'])
            ->orderBy('starts_at')->get();
        $blocks = CourtBlock::where('starts_at', '<', $to)->where('ends_at', '>', $from)->get();

        // Canchas inactivas o en mantención que igual tienen reservas ese día: se muestran marcadas para no perderlas.
        $extraIds = $reservations->pluck('court_id')->unique()->diff($courts->pluck('id'));
        $extra = $extraIds->isEmpty() ? collect() : Court::withTrashed()->whereIn('id', $extraIds)->ordered()->get();

        return Inertia::render('admin/reservations/grid', [
            'date' => $date->toDateString(),
            'date_label' => ucfirst($date->translatedFormat('l j \d\e F')),
            'is_today' => $date->isToday(),
            'open' => $hours ? $hours[0]->format('H:i') : null,
            'close' => $hours ? $hours[1]->format('H:i') : null,
            'slot_minutes' => (int) $club->setting('slot_minutes'),
            'courts' => $courts->map(fn ($c) => Present::court($c) + ['off' => false])
                ->concat($extra->map(fn ($c) => Present::court($c) + ['off' => true]))->values(),
            'reservations' => $reservations->map(fn ($r) => Present::reservation($r) + [
                'off_hours' => ! $hours || $r->starts_at->lt($hours[0]) || $r->ends_at->gt($hours[1]),
            ]),
            'blocks' => $blocks->map(fn ($b) => Present::block($b)),
            'coaches' => $club->usersWithRole(Role::Coach)->orderBy('name')->get(['users.id', 'users.name']),
            'summary' => [
                'count' => $reservations->count(),
                'billed' => (int) $reservations->sum(fn ($r) => $r->amountDue()),
                'paid' => (int) $reservations->sum('paid'),
            ],
            'methods' => $this->methods(),
        ]);
    }

    public function index(Request $request)
    {
        $q = Reservation::with(['court', 'user', 'coach', 'creator', 'participants'])
            ->when($request->boolean('por_armar'), fn ($q) => $q->whereIn('type', ['normal', 'fixed'])->whereIn('status', ['pending', 'confirmed'])
                ->where('starts_at', '>=', now())->has('participants', '<', (int) $this->current->get()->setting('players_per_court', 4)))
            ->when(SafeDate::orNull($request->query('desde')), fn ($q, $d) => $q->where('starts_at', '>=', $d->startOfDay()))
            ->when(SafeDate::orNull($request->query('hasta')), fn ($q, $d) => $q->where('starts_at', '<=', $d->endOfDay()))
            ->when($request->query('estado'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('cancha'), fn ($q, $c) => $q->where('court_id', $c))
            ->when($request->query('buscar'), fn ($q, $s) => $q->where(fn ($w) => $w->where('guest_name', 'like', '%'.PersonName::format($s).'%')
                ->orWhereHas('user', fn ($u) => $u->where('name', 'like', '%'.PersonName::format($s).'%')->orWhere('phone', 'like', "%$s%"))))
            // Con saldo: lo cobrable según el estado (una cancelación tardía debe su cargo, no el total).
            ->when($request->boolean('con_saldo'), fn ($q) => $q->whereIn('status', Reservation::BILLABLE_STATUSES)
                ->whereRaw('paid < (case when status = ? then cancellation_charge else total end)', [ReservationStatus::LateCancelled->value]))
            ->orderByDesc('starts_at');

        return Inertia::render('admin/reservations/index', [
            'reservations' => $q->paginate(30)->withQueryString()->through(fn ($r) => Present::reservation($r)),
            'filters' => $request->only(['desde', 'hasta', 'estado', 'cancha', 'buscar', 'con_saldo', 'por_armar']),
            'courts' => Court::ordered()->get(['id', 'name']),
            'statuses' => ReservationStatus::optionList(),
            // Para abrir el detalle de una reserva sin pasar por la grilla.
            'sheet_courts' => Court::active()->ordered()->get()->map(fn ($c) => Present::court($c)),
            'methods' => $this->methods(),
        ]);
    }

    public function quote(Request $request, PricingService $pricing)
    {
        $court = Court::findOrFail($request->integer('court_id'));
        $user = $request->integer('user_id') ? User::find($request->integer('user_id')) : null;
        $request->validate(['starts_at' => ['required', 'date'], 'minutes' => ['nullable', 'integer', 'min:30', 'max:300']]);
        $start = CarbonImmutable::parse($request->query('starts_at'));
        $minutes = $request->integer('minutes', 90);
        $q = $pricing->quote($court, $start, $minutes, $user);

        return response()->json([
            'price' => $q['price'],
            'rate' => $q['rate']?->name,
            // La tarifa es de otra duración: el precio va en proporción (p. ej. tarifa de 90 min reservando 60).
            'prorated_from' => $q['rate'] && $q['rate']->duration_minutes !== $minutes ? $q['rate']->duration_minutes : null,
            'member' => $q['member'],
            'available' => $this->service->isAvailable($court, $start, $start->addMinutes($minutes)),
        ]);
    }

    public function show(Reservation $reservation)
    {
        $reservation->load(['court', 'user', 'coach', 'participants.user', 'creator', 'payments.receiver', 'payments.participant.user']);
        $extras = Sale::withoutGlobalScopes()->where('reservation_id', $reservation->id)->whereNull('voided_at')
            ->with(['payments.receiver', 'participant'])->orderBy('id')->get();
        $slots = Present::slots($reservation);
        if ($slots) {
            foreach ($slots as &$slot) {
                $slot['extras_due'] = $slot['player'] ? (int) $extras->where('reservation_participant_id', $slot['player']['id'])->sum(fn (Sale $s) => $s->balance()) : 0;
            }
            unset($slot);
        }
        $user = request()->user();

        return response()->json(Present::reservation($reservation) + [
            // `slot`: jugador al que corresponde (para corregirlo desde su fila); sin jugador, el pago va al titular.
            'payments' => $reservation->payments->map(fn ($p) => Present::payment($p) + ['player' => $p->participant?->displayName(),
                'kind' => 'court', 'slot' => $p->participant?->slot ?? 1])
                ->concat($extras->flatMap(fn (Sale $s) => $s->payments->map(fn ($p) => Present::payment($p) + ['player' => $s->concept,
                    'kind' => 'extra', 'slot' => $s->participant?->slot ?? 1])))
                ->sortBy('id')->values(),
            'extras' => $extras->map(fn (Sale $s) => ['id' => $s->id, 'concept' => $s->concept, 'quantity' => $s->quantity,
                'participant_id' => $s->reservation_participant_id, 'player' => $s->participant?->displayName(),
                'unit_price' => $s->unit_price, 'total' => $s->total, 'paid' => (int) $s->paid, 'balance' => $s->balance()])->values(),
            'extras_due' => $extras->sum(fn (Sale $s) => $s->balance()),
            // Catálogo para agregar consumos.
            'products' => $user->hasPermission(Permission::PaymentsCollect)
                ? Product::with('stockSource')->where('active', true)->orderBy('name')->get()
                    ->map(fn ($p) => ['id' => $p->id, 'name' => $p->name, 'price' => (int) $p->price, 'stock' => $p->availableStock()])
                : [],
            'slots' => $slots,
            'can' => [
                'manage' => request()->user()->hasPermission(Permission::ReservationsManage),
                'cancel' => request()->user()->hasPermission(Permission::ReservationsCancel),
                'discount' => request()->user()->hasPermission(Permission::ReservationsDiscount),
                'collect' => request()->user()->hasPermission(Permission::PaymentsCollect),
                'refund' => request()->user()->hasPermission(Permission::PaymentsRefund),
            ],
            // Sin caja abierta, un cobro en efectivo queda fuera de los cierres hasta que se abra la caja hoy.
            'register_open' => app(PaymentService::class)->openRegister($reservation->club_id) !== null,
        ]);
    }

    public function store(Request $request)
    {
        $member = $this->member();
        $data = $request->validate([
            'court_id' => ['required', 'integer'],
            'starts_at' => ['required', 'date'],
            'minutes' => ['required', 'integer', 'min:30', 'max:300'],
            'user_id' => ['nullable', 'integer', $member],
            'guest_name' => ['nullable', 'string', 'max:120'],
            'guest_phone' => ['nullable', 'string', 'max:30'],
            'type' => ['nullable', Rule::enum(ReservationType::class)],
            'coach_id' => ['nullable', 'integer', $member],
            'participants' => ['array', 'max:5'],
            'participants.*.user_id' => ['nullable', 'integer', $member],
            'participants.*.name' => ['nullable', 'string', 'max:120'],
            'discount' => ['nullable', 'integer', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'price' => ['nullable', 'integer', 'min:0'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'pay_amount' => ['nullable', 'integer', 'min:0'],
            'pay_method' => ['nullable', 'required_with:pay_amount', Rule::enum(PaymentMethod::class)],
        ], ['user_id.exists' => 'El jugador no pertenece al club.', 'coach_id.exists' => 'El profesor no pertenece al club.',
            'participants.*.user_id.exists' => 'Uno de los jugadores no pertenece al club.']);
        $user = $request->user();
        $club = $this->current->get();
        if ((! empty($data['discount']) || isset($data['price'])) && ! $user->hasPermission(Permission::ReservationsDiscount)) {
            throw new BusinessRuleException('Tu perfil no permite aplicar descuentos ni cambiar el precio de la reserva.');
        }
        $pay = ! empty($data['pay_amount']);
        if ($pay && ! $user->hasPermission(Permission::PaymentsCollect)) {
            throw new BusinessRuleException('Tu perfil no permite cobrar. Crea la reserva sin cobro y pide a quien cobra que registre el pago.');
        }
        if (! empty($data['coach_id'])) {
            if (! User::find($data['coach_id'])?->hasRole(Role::Coach, $club)) {
                throw new BusinessRuleException('La persona elegida no es profesor del club.');
            }
            $data['type'] = ReservationType::ClassSession->value;
        }

        // Reserva y cobro van juntos: si el cobro no procede (por ejemplo, supera el total), no queda la reserva a medias.
        $reservation = DB::transaction(function () use ($club, $data, $user, $pay) {
            $reservation = $this->service->create($club, $data, $user);
            if ($pay) {
                app(PaymentService::class)->register($reservation, (int) $data['pay_amount'], $data['pay_method'], $user);
            }

            return $reservation;
        });
        if ($reservation->user?->email) {
            rescue(fn () => $reservation->user->notify(new ReservationNotification($reservation)), report: true);
        }

        return back()->with('success', "Reserva creada: {$reservation->court->name} {$reservation->starts_at->format('d/m H:i')}.");
    }

    public function move(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['court_id' => ['required', 'integer'], 'starts_at' => ['required', 'date'], 'minutes' => ['nullable', 'integer', 'min:30', 'max:300']]);
        $before = $reservation->total;
        $moved = $this->service->move($reservation, $data['court_id'], $data['starts_at'], $data['minutes'] ?? null, $request->user());

        return back()->with('success', $moved->total !== $before
            ? 'Reserva movida. Nuevo valor: $'.number_format($moved->total, 0, ',', '.').'.'
            : 'Reserva movida.');
    }

    public function cancel(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255'], 'waive' => ['boolean']]);
        if (! empty($data['waive']) && ! $request->user()->hasPermission(Permission::ReservationsDiscount)) {
            throw new BusinessRuleException('Tu perfil no permite perdonar el cargo por cancelación tardía.');
        }
        $this->service->cancel($reservation, $data['reason'] ?? null, (bool) ($data['waive'] ?? false), $request->user());
        // Si ya pasó la hora no se avisa: lo normal es que no llegó y el club la está bajando.
        if ($reservation->user?->email && $reservation->starts_at->isFuture()) {
            rescue(fn () => $reservation->user->notify(new ReservationNotification($reservation, 'cancelled')), report: true);
        }

        return back()->with('success', $reservation->status === ReservationStatus::LateCancelled
            ? 'Reserva cancelada fuera de plazo: queda un cargo de $'.number_format($reservation->cancellation_charge, 0, ',', '.').'.'
            : 'Reserva cancelada sin cargo.');
    }

    /** Perdona la multa de una reserva que ya se canceló fuera de plazo. */
    public function waiveCharge(Reservation $reservation)
    {
        $this->service->waiveCancellationCharge($reservation);

        return back()->with('success', 'Multa quitada. Ya no figura como deuda.');
    }

    /** Elimina una reserva (error o prueba). Distinto de cancelar: no queda registro en la agenda. */
    public function destroy(Request $request, Reservation $reservation)
    {
        // A quien la tenía se le avisa que quedó cancelada (no si ya se le avisó al cancelarla, ni si ya pasó).
        $notify = $reservation->user?->email && ! $reservation->isCancelled() && $reservation->starts_at->isFuture();
        $reservation->loadMissing(['club', 'court', 'user']);
        $this->service->delete($reservation, $request->user());
        if ($notify) {
            // Sin cola: la reserva ya no existe en la base y no se podría volver a leer.
            rescue(fn () => $reservation->user->notifyNow(new ReservationNotification($reservation, 'cancelled')), report: true);
        }

        return back()->with('success', $notify ? 'Reserva eliminada. Le avisamos por correo a '.$reservation->user->name.'.' : 'Reserva eliminada.');
    }

    /** Agrega un consumo (producto del club) a la reserva; queda por cobrar. */
    public function addExtra(Request $request, Reservation $reservation, ReservationExtrasService $extras)
    {
        $data = $request->validate(['product_id' => ['required', 'integer'], 'quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'participant_id' => ['nullable', 'integer']]);
        $sale = $extras->add($reservation, $data['product_id'], $data['quantity'], $request->user(), $data['participant_id'] ?? null);

        return back()->with('success', "Agregado: {$sale->quantity} × {$sale->concept}".($sale->customer_name ? " a {$sale->customer_name}" : '').'.');
    }

    public function removeExtra(Request $request, Reservation $reservation, Sale $sale, ReservationExtrasService $extras)
    {
        $extras->remove($reservation, $sale, $request->user());

        return back()->with('success', 'Consumo quitado.');
    }

    /** Cobra todo lo pendiente (cancha y consumos) con un medio de pago. */
    public function payAll(Request $request, Reservation $reservation, ReservationExtrasService $extras)
    {
        $data = $request->validate(['method' => ['required', Rule::enum(PaymentMethod::class)]]);
        $total = $extras->payAll($reservation, $data['method'], $request->user());

        return back()->with('success', 'Cobrado '.Money::clp($total).'.');
    }

    /** Cobra a un jugador su parte de la cancha y sus consumos. */
    public function payPlayer(Request $request, Reservation $reservation, int $slot, ReservationExtrasService $extras)
    {
        $data = $request->validate(['method' => ['required', Rule::enum(PaymentMethod::class)]]);
        $total = $extras->payPlayer($reservation, $slot, $data['method'], $request->user());

        return back()->with('success', 'Cobrado '.Money::clp($total).'.');
    }

    /** Anula un pago de la reserva o de sus consumos (p. ej. uno registrado dos veces). */
    public function voidPayment(Request $request, Reservation $reservation, Payment $payment, ReservationExtrasService $extras)
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255']]);
        $extras->voidPayment($reservation, $payment, $data['reason'] ?? null, $request->user());

        return back()->with('success', 'Pago anulado.');
    }

    /** Fija el valor de la reserva (p. ej. si se hizo en un horario sin tarifa). */
    public function price(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['price' => ['required', 'integer', 'min:0', 'max:10000000']]);
        $this->service->setPrice($reservation, $data['price'], $request->user());

        return back()->with('success', 'Valor de la reserva actualizado.');
    }

    public function status(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['status' => ['required', Rule::in(['played', 'no_show', 'confirmed'])]]);
        match ($data['status']) {
            'played' => $this->service->markPlayed($reservation),
            'no_show' => $this->service->markNoShow($reservation, $request->user()),
            'confirmed' => $this->service->markConfirmed($reservation),
        };

        return back()->with('success', 'Estado actualizado.');
    }

    public function pay(Request $request, Reservation $reservation, PaymentService $payments)
    {
        $data = $request->validate(['amount' => ['required', 'integer', 'min:1'], 'method' => ['required', Rule::enum(PaymentMethod::class)],
            'notes' => ['nullable', 'string', 'max:255'], 'slot' => ['nullable', 'integer', 'min:1', 'max:8']]);
        if (! empty($data['slot'])) {
            $payment = $this->players->pay($reservation, (int) $data['slot'], $data['amount'], $data['method'], $request->user());

            return back()->with('success', 'Pago de '.$payment->participant?->displayName().' registrado.');
        }
        $payments->register($reservation, $data['amount'], $data['method'], $request->user(), $data['notes'] ?? null);

        return back()->with('success', 'Pago registrado.');
    }

    /** Pone o cambia al jugador de un cupo de la cancha. */
    public function setPlayer(Request $request, Reservation $reservation, int $slot)
    {
        $data = $request->validate([
            'user_id' => ['nullable', 'integer', $this->member()],
            'name' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
        ], ['user_id.exists' => 'El jugador no pertenece al club.']);
        $p = $this->players->setPlayer($reservation, $slot, $data, $request->user());

        return back()->with('success', "{$p->displayName()} queda como jugador {$slot}.");
    }

    public function clearPlayer(Reservation $reservation, int $slot)
    {
        $this->players->clearPlayer($reservation, $slot);

        return back()->with('success', "Cupo {$slot} libre.");
    }

    public function playerDiscount(Request $request, Reservation $reservation, int $slot)
    {
        $data = $request->validate(['amount' => ['required', 'integer', 'min:0'], 'reason' => ['nullable', 'string', 'max:255']]);
        $this->players->setDiscount($reservation, $slot, $data['amount'], $data['reason'] ?? null, $request->user());

        return back()->with('success', $data['amount'] > 0 ? 'Descuento aplicado.' : 'Descuento quitado.');
    }

    public function storeSeries(Request $request)
    {
        $data = $request->validate([
            'court_id' => ['required', 'integer'],
            'weekday' => ['required', 'integer', 'between:1,7'],
            'start_time' => ['required', 'date_format:H:i'],
            'minutes' => ['required', 'integer', 'min:30'],
            'starts_on' => ['required', 'date'],
            'ends_on' => ['required', 'date', 'after_or_equal:starts_on'],
            'user_id' => ['nullable', 'integer', $this->member()],
            'guest_name' => ['nullable', 'string', 'max:120'],
            'price' => ['nullable', 'integer', 'min:0'],
            'notes' => ['nullable', 'string', 'max:255'],
        ], ['user_id.exists' => 'El jugador no pertenece al club.']);
        if (empty($data['user_id']) && blank($data['guest_name'] ?? null)) {
            throw new BusinessRuleException('Indica el jugador titular o el nombre del invitado.');
        }
        if (isset($data['price']) && ! $request->user()->hasPermission(Permission::ReservationsDiscount)) {
            throw new BusinessRuleException('Tu perfil no permite fijar un precio especial para el turno fijo.');
        }
        $result = $this->service->createSeries($this->current->get(), $data, $request->user());
        $msg = "Turno fijo creado: {$result['created']} reservas.";
        if ($result['skipped']) {
            $dates = array_map(fn ($s) => explode(':', $s, 2)[0], $result['skipped']);
            $msg .= ' Se saltaron '.count($dates).' '.(count($dates) === 1 ? 'fecha ocupada' : 'fechas ocupadas').': '.implode(', ', $dates).'.';
        }

        return back()->with('success', $msg);
    }

    public function cancelSeries(ReservationSeries $series)
    {
        $n = $this->service->cancelSeries($series);

        return back()->with('success', "Turno fijo terminado; se cancelaron {$n} reservas futuras.");
    }

    /** Regla de validación: el usuario debe pertenecer al club actual. */
    protected function member(): Exists
    {
        return Rule::exists('club_user', 'user_id')->where('club_id', $this->current->id());
    }

    protected function methods()
    {
        return collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values();
    }
}
