<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\Reservation;
use App\Models\Sanction;
use App\Models\Tournament;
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
        $now = now();
        $upcoming = Reservation::with(['court', 'user', 'coach'])->blocking()
            ->where('ends_at', '>=', $now)->where('starts_at', '<=', $now->endOfDay())
            ->orderBy('starts_at')->limit(12)->get()->map(fn ($r) => Present::reservation($r));

        $week = $reports->courtPerformance($club, CarbonImmutable::today()->subDays(6), CarbonImmutable::today());

        return Inertia::render('admin/dashboard', [
            'today' => $reports->today($club),
            'upcoming' => $upcoming,
            'week_courts' => $week,
            'week_income' => $reports->income($club, CarbonImmutable::today()->subDays(13), CarbonImmutable::today())['daily'],
            'tournaments' => Tournament::whereIn('status', ['registration', 'in_progress'])->orderBy('starts_on')->limit(4)->get()
                ->map(fn ($t) => Present::tournament($t) + ['registrations' => $t->registrations()->whereIn('tournament_registrations.status', ['pending', 'confirmed'])->count()]),
            'active_sanctions' => Sanction::activeBlocking()->count(),
        ]);
    }
}
