<?php

namespace App\Http\Controllers\Club\Public;

use App\Http\Controllers\Controller;
use App\Models\RankingPoint;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\RankingService;
use App\Support\CurrentClub;
use Illuminate\Support\Collection;
use Inertia\Inertia;

/** Perfil público de un jugador del club: ranking, títulos, efectividad, evolución y últimos partidos. */
class PlayerController extends Controller
{
    public function show(User $user, CurrentClub $current, RankingService $ranking)
    {
        $club = $current->get();
        $membership = $user->membershipIn($club);
        abort_unless($membership, 404);

        $matches = $this->matches($club->id, $user->id);
        $done = $matches->filter(fn (TournamentMatch $m) => in_array($m->status->value, ['finished', 'walkover', 'retired'], true));
        $stats = ['played' => 0, 'won' => 0, 'games_for' => 0, 'games_against' => 0];
        foreach ($done as $m) {
            $side = $this->side($m, $user->id);
            $stats['played']++;
            $stats['won'] += (int) ($m->winner !== null && (int) $m->winner === $side);
            $stats['games_for'] += $side === 1 ? $m->team1_games : $m->team2_games;
            $stats['games_against'] += $side === 1 ? $m->team2_games : $m->team1_games;
        }
        $games = $stats['games_for'] + $stats['games_against'];

        $overall = collect($ranking->table($club))->firstWhere('user_id', $user->id);
        $inCategory = $membership->category && in_array($membership->category, $ranking->levels($club), true)
            ? collect($ranking->table($club, $membership->category))->firstWhere('user_id', $user->id) : null;

        $points = RankingPoint::withoutGlobalScopes()->with('tournament')->where('club_id', $club->id)->where('user_id', $user->id)
            ->orderBy('awarded_on')->orderBy('id')->get();
        $titles = $points->where('stage_reached.value', 'champion')->unique(fn ($p) => $p->tournament_category_id ?? 'manual-'.$p->id)->values();

        return Inertia::render('club/player', [
            'player' => [
                'id' => $user->id,
                'name' => $user->name,
                'photo' => $user->photoUrl(),
                'category' => $membership->category,
                'side' => $membership->side?->getLabel(),
                'is_member' => $membership->isActiveMember(),
                'since' => $membership->created_at?->translatedFormat('F Y'),
            ],
            'ranking' => [
                'position' => $overall['position'] ?? null,
                'points' => $overall['points'] ?? 0,
                'category_position' => $inCategory['position'] ?? null,
                'validity_months' => (int) $club->setting('ranking_validity_months'),
            ],
            'stats' => [
                'tournaments' => $matches->map(fn ($m) => $m->category?->tournament_id)->filter()->unique()->count(),
                'titles' => $titles->count(),
                'played' => $stats['played'],
                'won' => $stats['won'],
                'lost' => $stats['played'] - $stats['won'],
                'win_rate' => $stats['played'] ? (int) round($stats['won'] * 100 / $stats['played']) : null,
                'games_for' => $stats['games_for'],
                'games_against' => $stats['games_against'],
                'effectiveness' => $games ? (int) round($stats['games_for'] * 100 / $games) : null,
            ],
            'titles' => $titles->map(fn ($p) => [
                'tournament' => $p->tournament?->name, 'slug' => $p->tournament?->slug, 'level' => $p->level,
                'date' => $p->awarded_on?->format('Y-m-d'),
            ]),
            'evolution' => $this->evolution($points),
            'recent' => $done->take(10)->values()->map(fn (TournamentMatch $m) => $this->matchRow($m, $user->id)),
        ]);
    }

    /** Partidos de torneo del club en que jugó (sin «pasa directo»), del más reciente al más antiguo. */
    protected function matches(int $clubId, int $userId): Collection
    {
        return TournamentMatch::withoutGlobalScopes()->with(['category.tournament', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->where('club_id', $clubId)->where('status', '!=', 'bye')
            ->where(fn ($q) => $q->where('team1_player1_id', $userId)->orWhere('team1_player2_id', $userId)
                ->orWhere('team2_player1_id', $userId)->orWhere('team2_player2_id', $userId))
            ->get()
            ->sortByDesc(fn (TournamentMatch $m) => ($m->finished_at ?? $m->scheduled_at ?? $m->updated_at)?->timestamp ?? 0)
            ->values();
    }

    protected function side(TournamentMatch $m, int $userId): int
    {
        return in_array($userId, $m->playerIds(1), true) ? 1 : 2;
    }

    /** Puntos de ranking acumulados por fecha (todos los obtenidos, vigentes o no). */
    protected function evolution(Collection $points): array
    {
        $total = 0;
        $out = [];
        foreach ($points->groupBy(fn ($p) => $p->awarded_on?->format('Y-m-d')) as $date => $group) {
            $gained = (int) $group->sum('points');
            $total += $gained;
            $out[] = ['date' => $date, 'gained' => $gained, 'total' => $total,
                'reason' => $group->map(fn ($p) => $p->tournament?->name)->filter()->unique()->implode(' · ')];
        }

        return $out;
    }

    protected function matchRow(TournamentMatch $m, int $userId): array
    {
        $side = $this->side($m, $userId);
        $people = fn (int $s) => collect($s === 1 ? [$m->t1p1, $m->t1p2] : [$m->t2p1, $m->t2p2])->filter()
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name])->values()->all();
        $tournament = $m->category?->tournament;

        return [
            'id' => $m->id,
            'tournament' => $tournament?->name,
            'tournament_slug' => $tournament?->slug,
            'category' => $m->category?->name,
            'round' => $m->roundLabel(),
            'date' => ($m->finished_at ?? $m->scheduled_at)?->format('Y-m-d'),
            'partners' => array_values(array_filter($people($side), fn ($p) => $p['id'] !== $userId)),
            'rivals' => $people($side === 1 ? 2 : 1),
            'score' => $this->scoreFor($m, $side),
            'games_for' => $side === 1 ? $m->team1_games : $m->team2_games,
            'games_against' => $side === 1 ? $m->team2_games : $m->team1_games,
            'result' => $m->winner === null ? 'draw' : ((int) $m->winner === $side ? 'won' : 'lost'),
        ];
    }

    /** Marcador visto desde el lado del jugador («6-4 3-6 10-8»). */
    protected function scoreFor(TournamentMatch $m, int $side): string
    {
        if ($m->status->value === 'walkover') {
            return 'W.O.';
        }

        return trim(collect($m->score ?? [])->map(fn ($s) => $side === 1 ? ($s[0] ?? 0).'-'.($s[1] ?? 0) : ($s[1] ?? 0).'-'.($s[0] ?? 0))->implode('  ')
            .($m->status->value === 'retired' ? ' (ret.)' : ''));
    }
}
