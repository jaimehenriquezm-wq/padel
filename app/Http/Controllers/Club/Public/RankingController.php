<?php

namespace App\Http\Controllers\Club\Public;

use App\Enums\CategoryGender;
use App\Http\Controllers\Controller;
use App\Services\RankingService;
use App\Support\CurrentClub;
use Illuminate\Http\Request;
use Inertia\Inertia;

class RankingController extends Controller
{
    public function index(Request $request, CurrentClub $current, RankingService $ranking)
    {
        $club = $current->get();
        $levels = $ranking->levels($club);
        // Sin filtro por defecto: «Todas» incluye los puntos de categorías sin nivel.
        $level = $request->query('categoria') ?: null;
        $gender = $request->query('genero');

        return Inertia::render('club/ranking', [
            'levels' => $levels,
            'level' => $level,
            'gender' => $gender,
            'genders' => CategoryGender::options(),
            'rows' => $ranking->table($club, $level, $gender),
            'validity_months' => (int) $club->setting('ranking_validity_months'),
            'me' => $request->user()?->id,
        ]);
    }
}
