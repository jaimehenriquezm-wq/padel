<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\Permission;
use App\Http\Controllers\Controller;
use App\Models\Club;
use App\Models\Reservation;
use App\Models\Sanction;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Services\ReportService;
use App\Support\CurrentClub;
use App\Support\Present;
use Carbon\CarbonImmutable;
use Inertia\Inertia;

class DashboardController extends Controller
{
    public function index(CurrentClub $current, ReportService $reports)
    {
        $club = $current->get();
        if (! $club->edition->hasBookings()) {
            return $this->tournamentsHome($club);
        }
        $now = now();
        $upcoming = Reservation::with(['court', 'user', 'coach'])->blocking()
            ->where('ends_at', '>=', $now)->where('starts_at', '<=', $now->endOfDay())
            ->orderBy('starts_at')->limit(12)->get()->map(fn ($r) => Present::reservation($r));

        $week = $reports->courtPerformance($club, CarbonImmutable::today()->subDays(6), CarbonImmutable::today());
        $user = request()->user();
        // Los montos solo para perfiles con acceso a caja, finanzas o reportes.
        $money = $user->hasPermission(Permission::CashView, $club) || $user->hasPermission(Permission::FinanceView, $club) || $user->hasPermission(Permission::ReportsView, $club);
        $today = $reports->today($club);
        if (! $money) {
            $today = array_merge($today, ['income' => 0, 'income_by_method' => [], 'expenses' => 0, 'register' => null, 'handovers' => []]);
            $week = array_map(fn ($c) => array_merge($c, ['revenue' => 0, 'revenue_per_open_hour' => 0]), $week);
        }

        return Inertia::render('admin/dashboard', [
            'today' => $today,
            'show_money' => $money,
            'upcoming' => $user->hasPermission(Permission::ReservationsView, $club) ? $upcoming : [],
            'week_courts' => $week,
            'week_income' => $money ? $reports->income($club, CarbonImmutable::today()->subDays(13), CarbonImmutable::today())['daily'] : [],
            'tournaments' => Tournament::whereIn('status', ['registration', 'in_progress'])->orderBy('starts_on')->limit(4)->get()
                ->map(fn ($t) => Present::tournament($t) + ['registrations' => $t->registrations()->whereIn('tournament_registrations.status', ['pending', 'confirmed'])->count()]),
            'active_sanctions' => Sanction::activeBlocking()->count(),
        ]);
    }

    /** Inicio de un club «Solo torneos»: campeonatos, inscripciones, partidos del día y cobros pendientes. */
    protected function tournamentsHome(Club $club)
    {
        $user = request()->user();
        $active = Tournament::with('categories')->whereIn('status', ['registration', 'in_progress'])->orderBy('starts_on')->get();
        $regs = TournamentRegistration::whereIn('tournament_category_id', TournamentCategory::whereIn('tournament_id', $active->pluck('id'))->pluck('id'))
            ->whereIn('status', ['pending', 'confirmed'])->get();
        $matchesToday = TournamentMatch::with(['category.tournament', 'court', 't1p1', 't1p2', 't2p1', 't2p2', 'team1', 'team2'])
            ->whereDate('scheduled_at', today())->orderBy('scheduled_at')->limit(30)->get();

        return Inertia::render('admin/dashboard-tournaments', [
            'stats' => [
                'active' => $active->count(),
                'registrations' => $regs->count(),
                'pending_payment' => $user->hasPermission(Permission::PaymentsCollect, $club) ? (int) $regs->sum(fn ($r) => $r->balance()) : null,
                'matches_today' => $matchesToday->count(),
                'players' => $club->memberships()->where('active', true)->count(),
            ],
            'tournaments' => $active->map(fn ($t) => Present::tournament($t) + [
                'registrations' => $regs->filter(fn ($r) => in_array($r->tournament_category_id, $t->categories->pluck('id')->all(), true))->count(),
            ]),
            'upcoming' => Tournament::where('status', 'draft')->orderBy('starts_on')->limit(4)->get()->map(fn ($t) => Present::tournament($t)),
            'matches_today' => $matchesToday->map(fn (TournamentMatch $m) => [
                'id' => $m->id, 'time' => $m->scheduled_at?->format('H:i'), 'court' => $m->court?->label(),
                'tournament' => $m->category?->tournament?->name, 'tournament_slug' => $m->category?->tournament?->slug,
                'category' => $m->category?->name, 'team1' => $m->teamName(1), 'team2' => $m->teamName(2),
                'status' => $m->status->getLabel(), 'finished' => $m->isDone(),
            ]),
        ]);
    }
}
