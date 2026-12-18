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
        // Por defecto, el jugador conectado ve su propia categoría (el ranking se compara dentro de cada una);
        // «Todas» (categoria=todas) junta los puntos de todas, incluidas las categorías sin nivel.
        $level = $request->query('categoria') ?: null;
        if ($level === 'todas') {
            $level = null;
        } elseif (! $request->has('categoria') && ($mine = $request->user()?->membershipIn($club)?->category) && in_array($mine, $levels, true)) {
            $level = $mine;
        }
        $gender = $request->query('genero');

        return Inertia::render('club/ranking', [
            'levels' => $levels,
            'level' => $level,
            'gender' => $gender,
            'genders' => CategoryGender::options(),
            'rows' => $ranking->table($club, $level, $gender),
            'validity_months' => (int) $club->setting('ranking_validity_months'),
            'description' => trim((string) $club->setting('ranking_description')) ?: null,
            'me' => $request->user()?->id,
        ]);
    }
}
