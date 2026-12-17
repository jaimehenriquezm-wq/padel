<?php

namespace App\Http\Controllers\Club\Account;

use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\CoachSettlement;
use App\Models\Reservation;
use App\Models\Sanction;
use App\Models\TournamentRegistration;
use App\Notifications\ReservationNotification;
use App\Services\BalanceService;
use App\Services\RankingService;
use App\Services\ReservationService;
use App\Services\Tournament\MyMatchesService;
use App\Support\CurrentClub;
use App\Support\Present;
use Illuminate\Http\Request;
use Inertia\Inertia;

/** Cuenta del jugador (y del profesor) dentro del club. */
class AccountController extends Controller
{
    public function show(Request $request, CurrentClub $current, RankingService $ranking, BalanceService $balances)
    {
        $club = $current->get();
        $user = $request->user();
        $membership = $user->membershipIn($club);
        $isCoach = $user->hasRole(Role::Coach, $club) && ! $user->is_superadmin;

        // También los partidos donde lo anotaron como jugador 2, 3 o 4.
        $mine = fn ($q) => $q->where('user_id', $user->id)->orWhereHas('participants', fn ($p) => $p->where('user_id', $user->id));
        $upcoming = Reservation::with(['court', 'coach', 'participants.user'])->where($mine)
            ->whereIn('status', ['pending', 'confirmed'])->where('starts_at', '>=', now()->subHour())->orderBy('starts_at')->get();
        $past = Reservation::with(['court', 'coach', 'participants.user'])->where($mine)->where('starts_at', '<', now())->latest('starts_at')->limit(10)->get();

        $points = $ranking->pointsFor($club->id, [$user->id])[$user->id] ?? 0;
        $position = null;
        if ($membership?->category) {
            foreach ($ranking->table($club, $membership->category) as $row) {
                if ($row['user_id'] === $user->id) {
                    $position = $row['position'];
                }
            }
        }

        return Inertia::render('club/account', [
            'member' => [
                'category' => $membership?->category,
                'is_member' => (bool) $membership?->isActiveMember(),
                'member_until' => $membership?->member_until?->format('d/m/Y'),
                'since' => $membership?->created_at?->format('d/m/Y'),
            ],
            'upcoming' => $upcoming->map(fn ($r) => Present::reservation($r) + ['can_cancel' => $r->user_id === $user->id && $r->starts_at->isFuture(),
                'free_cancel' => now()->diffInMinutes($r->starts_at, false) / 60 >= (int) $club->setting('free_cancel_hours')]),
            'past' => $past->map(fn ($r) => Present::reservation($r)),
            // «Mis partidos»: próximo partido, rivales, resultados, grupo y llave de los torneos en que juega.
            'my_matches' => app(MyMatchesService::class)->forClub($club, $user),
            'registrations' => TournamentRegistration::with(['category.tournament', 'player1', 'player2'])
                ->where(fn ($q) => $q->where('player1_id', $user->id)->orWhere('player2_id', $user->id))->latest()->limit(10)->get()
                ->map(fn ($r) => Present::registration($r) + ['tournament' => $r->category->tournament->name, 'tournament_slug' => $r->category->tournament->slug, 'category' => $r->category->name]),
            'ranking' => ['points' => $points, 'position' => $position, 'category' => $membership?->category],
            'balance' => $balances->balanceFor($club, $user->id),
            'sanction' => ($s = Sanction::activeBlocking()->where('user_id', $user->id)->first()) ? Present::sanction($s) : null,
            'free_cancel_hours' => (int) $club->setting('free_cancel_hours'),
            'coach' => $isCoach ? [
                'agenda' => Reservation::with(['court', 'user', 'participants'])->where('coach_id', $user->id)->whereIn('status', ['pending', 'confirmed'])
                    ->where('starts_at', '>=', today())->orderBy('starts_at')->limit(30)->get()->map(fn ($r) => Present::reservation($r)),
                'month' => [
                    'classes' => Reservation::where('coach_id', $user->id)->whereIn('status', ['played', 'no_show'])->where('starts_at', '>=', now()->startOfMonth())->count(),
                    'amount' => (int) Reservation::where('coach_id', $user->id)->whereIn('status', ['played', 'no_show'])->where('starts_at', '>=', now()->startOfMonth())->sum('coach_amount'),
                ],
                'settlements' => CoachSettlement::where('coach_id', $user->id)->latest('period_end')->limit(12)->get()->map(fn ($s) => [
                    'id' => $s->id, 'period' => $s->period_start->format('d/m').' – '.$s->period_end->format('d/m/Y'), 'hours' => $s->hours,
                    'classes' => $s->classes_count, 'total' => $s->total, 'status' => $s->status->getLabel(), 'paid_at' => $s->paid_at?->format('d/m/Y'),
                ]),
            ] : null,
        ]);
    }

    public function cancel(Request $request, Reservation $reservation, ReservationService $service)
    {
        if ($reservation->user_id !== $request->user()->id) {
            abort(403);
        }
        if ($reservation->starts_at->isPast()) {
            throw new BusinessRuleException('Esta reserva ya comenzó.');
        }
        $service->cancel($reservation, 'Cancelada por el jugador');
        rescue(fn () => $request->user()->notify(new ReservationNotification($reservation, 'cancelled')), report: true);

        return back()->with('success', $reservation->cancellation_charge > 0
            ? 'Reserva cancelada fuera de plazo: queda un cargo de $'.number_format($reservation->cancellation_charge, 0, ',', '.').'.'
            : 'Reserva cancelada.');
    }
}
