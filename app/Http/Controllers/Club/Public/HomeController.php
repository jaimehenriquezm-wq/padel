<?php

namespace App\Http\Controllers\Club\Public;

use App\Http\Controllers\Controller;
use App\Models\Court;
use App\Models\OpeningHour;
use App\Models\Rate;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Services\RankingService;
use App\Support\CurrentClub;
use App\Support\Present;
use Inertia\Inertia;

/** Portada pública del club. */
class HomeController extends Controller
{
    public function show(CurrentClub $current, RankingService $ranking)
    {
        $club = $current->get();
        $tournaments = Tournament::public()->whereIn('status', ['registration', 'in_progress'])->orderBy('starts_on')->limit(6)->get();
        $live = TournamentMatch::with(['category.tournament', 'court', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->where('status', 'in_play')->whereHas('category.tournament', fn ($q) => $q->where('is_public', true))->limit(6)->get();

        // Un club «Solo torneos» no arrienda canchas en Padelea: no se publica un «Desde $…».
        $minPrice = $club->edition->hasBookings() ? Rate::where('active', true)->min('price') : null;

        return Inertia::render('club/home', [
            'courts' => Court::active()->ordered()->get()->map(fn ($c) => ['id' => $c->id, 'name' => $c->name, 'summary' => $c->description()]),
            'hours' => collect(range(1, 7))->map(function ($wd) {
                $h = OpeningHour::where('weekday', $wd)->first();

                return ['label' => OpeningHour::WEEKDAYS[$wd], 'closed' => (bool) $h?->closed,
                    'hours' => $h && ! $h->closed ? substr($h->opens_at, 0, 5).' – '.substr($h->closes_at, 0, 5) : null];
            }),
            'from_price' => $minPrice ? (int) $minPrice : null,
            'tournaments' => $tournaments->map(fn ($t) => Present::tournament($t) + [
                'categories' => $t->categories->map(fn ($c) => $c->name)->all(),
            ]),
            'live' => $live->map(fn ($m) => Present::match($m) + ['tournament' => $m->category->tournament->name, 'tournament_slug' => $m->category->tournament->slug, 'category' => $m->category->name]),
            'top_ranking' => array_slice($ranking->table($club), 0, 5),
            'regulations' => $club->regulations,
        ]);
    }
}
