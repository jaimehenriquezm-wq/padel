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
use App\Models\Reservation;
use App\Models\ReservationSeries;
use App\Models\User;
use App\Notifications\ReservationNotification;
use App\Services\ClubSchedule;
use App\Services\PaymentService;
use App\Services\PricingService;
use App\Services\ReservationService;
use App\Support\CurrentClub;
use App\Support\Present;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

class ReservationController extends Controller
{
    public function __construct(protected ReservationService $service, protected CurrentClub $current) {}

    /** Grilla del día: canchas en columnas, horas en filas. */
    public function grid(Request $request, ClubSchedule $schedule)
    {
        $club = $this->current->get();
        $date = CarbonImmutable::parse($request->query('fecha', today()->toDateString()));
        $hours = $schedule->hoursFor($club, $date);
        $courts = Court::active()->ordered()->get();

        $reservations = Reservation::with(['court', 'user', 'coach', 'participants', 'creator'])
            ->whereDate('starts_at', $date)->whereNotIn('status', ['cancelled', 'late_cancelled'])
            ->orderBy('starts_at')->get();
        $blocks = CourtBlock::whereDate('starts_at', '<=', $date)->whereDate('ends_at', '>=', $date)->get();

        return Inertia::render('admin/reservations/grid', [
            'date' => $date->toDateString(),
            'date_label' => ucfirst($date->translatedFormat('l j \d\e F')),
            'is_today' => $date->isToday(),
            'open' => $hours ? $hours[0]->format('H:i') : null,
            'close' => $hours ? $hours[1]->format('H:i') : null,
            'slot_minutes' => (int) $club->setting('slot_minutes'),
            'courts' => $courts->map(fn ($c) => Present::court($c)),
            'reservations' => $reservations->map(fn ($r) => Present::reservation($r)),
            'blocks' => $blocks->map(fn ($b) => Present::block($b)),
            'coaches' => $club->usersWithRole(Role::Coach)->orderBy('name')->get(['users.id', 'users.name']),
            'summary' => [
                'count' => $reservations->count(),
                'billed' => (int) $reservations->sum(fn ($r) => $r->amountDue()),
                'paid' => (int) $reservations->sum('paid'),
            ],
            'methods' => collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values(),
        ]);
    }

    public function index(Request $request)
    {
        $q = Reservation::with(['court', 'user', 'coach', 'creator'])
            ->when($request->query('desde'), fn ($q, $d) => $q->whereDate('starts_at', '>=', $d))
            ->when($request->query('hasta'), fn ($q, $d) => $q->whereDate('starts_at', '<=', $d))
            ->when($request->query('estado'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('cancha'), fn ($q, $c) => $q->where('court_id', $c))
            ->when($request->query('buscar'), fn ($q, $s) => $q->where(fn ($w) => $w->where('guest_name', 'like', "%$s%")
                ->orWhereHas('user', fn ($u) => $u->where('name', 'like', "%$s%")->orWhere('phone', 'like', "%$s%"))))
            ->when($request->boolean('con_saldo'), fn ($q) => $q->whereIn('status', Reservation::BILLABLE_STATUSES)->whereColumn('paid', '<', 'total'))
            ->orderByDesc('starts_at');

        return Inertia::render('admin/reservations/index', [
            'reservations' => $q->paginate(30)->withQueryString()->through(fn ($r) => Present::reservation($r)),
            'filters' => $request->only(['desde', 'hasta', 'estado', 'cancha', 'buscar', 'con_saldo']),
            'courts' => Court::ordered()->get(['id', 'name']),
            'statuses' => ReservationStatus::optionList(),
        ]);
    }

    public function quote(Request $request, PricingService $pricing)
    {
        $court = Court::findOrFail($request->integer('court_id'));
        $user = $request->integer('user_id') ? User::find($request->integer('user_id')) : null;
        $start = CarbonImmutable::parse($request->query('starts_at'));
        $minutes = $request->integer('minutes', 90);
        $q = $pricing->quote($court, $start, $minutes, $user);

        return response()->json([
            'price' => $q['price'],
            'rate' => $q['rate']?->name,
            'member' => $q['member'],
            'available' => $this->service->isAvailable($court, $start, $start->addMinutes($minutes)),
        ]);
    }

    public function show(Reservation $reservation)
    {
        $reservation->load(['court', 'user', 'coach', 'participants.user', 'creator', 'payments.receiver']);

        return response()->json(Present::reservation($reservation) + [
            'payments' => $reservation->payments->map(fn ($p) => Present::payment($p)),
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'court_id' => ['required', 'integer'],
            'starts_at' => ['required', 'date'],
            'minutes' => ['required', 'integer', 'min:30', 'max:300'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'guest_name' => ['nullable', 'string', 'max:120'],
            'guest_phone' => ['nullable', 'string', 'max:30'],
            'type' => ['nullable', Rule::enum(ReservationType::class)],
            'coach_id' => ['nullable', 'integer', 'exists:users,id'],
            'participants' => ['array', 'max:5'],
            'participants.*.user_id' => ['nullable', 'integer'],
            'participants.*.name' => ['nullable', 'string', 'max:120'],
            'discount' => ['nullable', 'integer', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'price' => ['nullable', 'integer', 'min:0'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'pay_amount' => ['nullable', 'integer', 'min:0'],
            'pay_method' => ['nullable', Rule::enum(PaymentMethod::class)],
        ]);
        if ((! empty($data['discount']) || isset($data['price'])) && ! $request->user()->hasPermission(Permission::ReservationsDiscount)) {
            throw new BusinessRuleException('Tu perfil no permite aplicar descuentos ni cambiar el precio de la reserva.');
        }
        if (! empty($data['coach_id'])) {
            $data['type'] = ReservationType::ClassSession->value;
        }
        $reservation = $this->service->create($this->current->get(), $data, $request->user());

        if (! empty($data['pay_amount']) && ! empty($data['pay_method'])) {
            app(PaymentService::class)->register($reservation, (int) $data['pay_amount'], $data['pay_method'], $request->user());
        }
        if ($reservation->user?->email) {
            rescue(fn () => $reservation->user->notify(new ReservationNotification($reservation)), report: true);
        }

        return back()->with('success', "Reserva creada: {$reservation->court->name} {$reservation->starts_at->format('d/m H:i')}.");
    }

    public function move(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['court_id' => ['required', 'integer'], 'starts_at' => ['required', 'date'], 'minutes' => ['nullable', 'integer', 'min:30']]);
        $this->service->move($reservation, $data['court_id'], $data['starts_at'], $data['minutes'] ?? null, $request->user());

        return back()->with('success', 'Reserva movida.');
    }

    public function cancel(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255'], 'waive' => ['boolean']]);
        $this->service->cancel($reservation, $data['reason'] ?? null, (bool) ($data['waive'] ?? false), $request->user());
        if ($reservation->user?->email) {
            rescue(fn () => $reservation->user->notify(new ReservationNotification($reservation, 'cancelled')), report: true);
        }

        return back()->with('success', $reservation->status === ReservationStatus::LateCancelled
            ? 'Reserva cancelada fuera de plazo: queda un cargo de $'.number_format($reservation->cancellation_charge, 0, ',', '.').'.'
            : 'Reserva cancelada sin cargo.');
    }

    public function status(Request $request, Reservation $reservation)
    {
        $data = $request->validate(['status' => ['required', Rule::in(['played', 'no_show', 'confirmed'])]]);
        match ($data['status']) {
            'played' => $this->service->markPlayed($reservation),
            'no_show' => $this->service->markNoShow($reservation, $request->user()),
            'confirmed' => $reservation->update(['status' => ReservationStatus::Confirmed]),
        };

        return back()->with('success', 'Estado actualizado.');
    }

    public function pay(Request $request, Reservation $reservation, PaymentService $payments)
    {
        $data = $request->validate(['amount' => ['required', 'integer', 'min:1'], 'method' => ['required', Rule::enum(PaymentMethod::class)], 'notes' => ['nullable', 'string', 'max:255']]);
        $payments->register($reservation, $data['amount'], $data['method'], $request->user(), $data['notes'] ?? null);

        return back()->with('success', 'Pago registrado.');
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
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'guest_name' => ['nullable', 'string', 'max:120'],
            'price' => ['nullable', 'integer', 'min:0'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        if (isset($data['price']) && ! $request->user()->hasPermission(Permission::ReservationsDiscount)) {
            throw new BusinessRuleException('Tu perfil no permite fijar un precio especial para el turno fijo.');
        }
        $result = $this->service->createSeries($this->current->get(), $data, $request->user());
        $msg = "Turno fijo creado: {$result['created']} reservas.";
        if ($result['skipped']) {
            $msg .= ' Se saltaron '.count($result['skipped']).' fechas con choque.';
        }

        return back()->with('success', $msg);
    }

    public function cancelSeries(ReservationSeries $series)
    {
        $n = $this->service->cancelSeries($series);

        return back()->with('success', "Turno fijo terminado; se cancelaron {$n} reservas futuras.");
    }
}
