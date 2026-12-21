<?php

namespace App\Http\Controllers\Club\Public;

use App\Enums\SanctionScope;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Reservation;
use App\Notifications\ReservationNotification;
use App\Services\ClubSchedule;
use App\Services\ClubSetupService;
use App\Services\PricingService;
use App\Services\ReservationService;
use App\Services\SanctionGuard;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;

/** Reserva en línea: el jugador elige día, duración y horario libre; paga en el club. */
class BookingController extends Controller
{
    public function index(Request $request, CurrentClub $current, ClubSchedule $schedule, PricingService $pricing)
    {
        $club = $current->get();
        if (! $club->edition->hasBookings()) {
            return redirect()->route('club.home')->with('error', 'Este club no ofrece reservas en línea.');
        }
        $user = $request->user();
        $isMember = $user?->membershipIn($club)?->isActiveMember();
        $maxDays = (int) $club->setting($isMember ? 'member_max_advance_days' : 'max_advance_days');

        // Fecha inválida o pasada (?fecha=abc, 2026-13-45): se muestra hoy.
        $fecha = (string) $request->query('fecha');
        $date = rescue(fn () => CarbonImmutable::createFromFormat('!Y-m-d', $fecha), null, report: false);
        if (! $date || $date->format('Y-m-d') !== $fecha || $date->lt(today())) {
            $date = CarbonImmutable::today();
        }
        $minutes = (int) $request->query('duracion', 90);
        $courts = Court::active()->ordered()->get();
        $hours = $schedule->hoursFor($club, $date);
        $tooFar = $date->gt(today()->addDays($maxDays));

        $slots = [];
        if ($hours && ! $tooFar && $club->online_booking_enabled) {
            $reservations = Reservation::blocking()->whereDate('starts_at', $date)->get()->groupBy('court_id');
            $blocks = CourtBlock::whereDate('starts_at', '<=', $date)->whereDate('ends_at', '>=', $date)->get()->groupBy('court_id');
            $step = (int) $club->setting('slot_minutes');
            foreach ($courts as $court) {
                if (! in_array($minutes, $court->durations ?? [60, 90, 120])) {
                    continue;
                }
                $times = [];
                for ($t = $hours[0]; $t->addMinutes($minutes)->lte($hours[1]); $t = $t->addMinutes($step)) {
                    $end = $t->addMinutes($minutes);
                    if ($t->lt(now()->addMinutes(15))) {
                        continue;
                    }
                    $busy = ($reservations[$court->id] ?? collect())->contains(fn ($r) => $r->starts_at->lt($end) && $r->ends_at->gt($t))
                        || ($blocks[$court->id] ?? collect())->contains(fn ($b) => $b->starts_at->lt($end) && $b->ends_at->gt($t));
                    // Sin tarifa para ese horario no se puede reservar en línea (quedaría a $0).
                    $quote = $busy ? null : $pricing->quote($court, $t, $minutes, $user);
                    $priced = $quote && $quote['rate'] !== null;
                    $times[] = ['time' => $t->format('H:i'), 'available' => $priced, 'price' => $priced ? $quote['price'] : null];
                }
                $slots[] = ['court' => ['id' => $court->id, 'name' => $court->name, 'summary' => $court->description()], 'times' => $times];
            }
        }

        $sanction = $user ? app(SanctionGuard::class)->blockingFor($user->id, $club->id, SanctionScope::Reservations) : null;

        return Inertia::render('club/booking', [
            'date' => $date->toDateString(),
            'date_label' => ucfirst($date->translatedFormat('l j \d\e F')),
            'minutes' => $minutes,
            'durations' => [60, 90, 120],
            'days' => collect(range(0, $maxDays))->map(fn ($i) => ['date' => today()->addDays($i)->toDateString(),
                'dow' => ucfirst(today()->addDays($i)->translatedFormat('D')), 'day' => today()->addDays($i)->format('j'),
                'month' => today()->addDays($i)->translatedFormat('M')]),
            'closed' => ! $hours,
            'too_far' => $tooFar,
            'enabled' => (bool) $club->online_booking_enabled,
            'slots' => $slots,
            'policies' => [
                'free_cancel_hours' => (int) $club->setting('free_cancel_hours'),
                'max_active' => (int) $club->setting('max_active_reservations'),
                'max_days' => $maxDays,
            ],
            'sanction' => $sanction?->summary(),
            'is_member' => (bool) $isMember,
        ]);
    }

    public function store(Request $request, CurrentClub $current, ReservationService $service, ClubSetupService $setup)
    {
        $club = $current->get();
        if ($request->user()->mustConfirmEmail()) {
            throw new BusinessRuleException('Confirma tu correo para reservar en línea: abre el enlace que te enviamos a '.$request->user()->email.'.');
        }
        if ($request->user()->missingPhoneFor($current->get())) {
            throw new BusinessRuleException('Falta tu teléfono: agrégalo en tu perfil para poder reservar.');
        }
        if (! $club->bookingOpen()) {
            throw new BusinessRuleException('Este club no tiene habilitada la reserva en línea.');
        }
        if ($request->user()->isBlockedIn($club)) {
            throw new BusinessRuleException('Tu cuenta está desactivada en este club. Habla con recepción para reactivarla.');
        }
        $data = $request->validate([
            'court_id' => ['required', 'integer'],
            'date' => ['required', 'date'],
            'time' => ['required', 'date_format:H:i'],
            'minutes' => ['required', 'integer', 'in:60,90,120'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $user = $request->user();
        if (! $user->membershipIn($club)) {
            $setup->addMember($club, $user, ['jugador']);
        }
        $reservation = $service->create($club, [
            'court_id' => $data['court_id'],
            'starts_at' => $data['date'].' '.$data['time'],
            'minutes' => $data['minutes'],
            'user_id' => $user->id,
            'notes' => trim('Reserva en línea. '.($data['notes'] ?? '')),
        ], $user, selfService: true);
        if ($user->email) {
            rescue(fn () => $user->notify(new ReservationNotification($reservation)), report: true);
        }

        return redirect()->route('club.account')->with('success', "¡Reserva lista! {$reservation->court->name}, ".$reservation->starts_at->translatedFormat('l j').' a las '.$reservation->starts_at->format('H:i').'. Se paga en el club.');
    }
}
