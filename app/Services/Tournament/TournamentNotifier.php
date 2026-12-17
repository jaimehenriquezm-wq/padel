<?php

namespace App\Services\Tournament;

use App\Enums\MatchStatus;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Notifications\TournamentMatchesNotification;
use Illuminate\Support\Collection;

/** Avisa por correo a los jugadores de un torneo cuando hay novedades de sus partidos. */
class TournamentNotifier
{
    /**
     * Envía el aviso a todos los jugadores (con correo) que juegan alguno de estos partidos. Un correo por jugador.
     *
     * @param  iterable<TournamentMatch>|Collection<int, TournamentMatch>  $matches
     */
    public function notify(Tournament $tournament, iterable $matches, string $kind): int
    {
        $ids = collect($matches)->flatMap(fn (TournamentMatch $m) => $m->isDone() ? [] : $m->allPlayerIds())->unique()->values();
        if ($ids->isEmpty()) {
            return 0;
        }
        $sent = 0;
        foreach (User::whereIn('id', $ids)->whereNotNull('email')->get() as $user) {
            rescue(function () use ($user, $tournament, $kind, &$sent) {
                $user->notify(new TournamentMatchesNotification($tournament, $kind));
                $sent++;
            }, report: true);
        }

        return $sent;
    }

    /** Partidos de toda una categoría (al sortear o al generar la llave). */
    public function categoryMatches(int $categoryId, ?array $stages = null): Collection
    {
        return TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $categoryId)
            ->when($stages, fn ($q) => $q->whereIn('stage', $stages))->get();
    }

    /**
     * Partidos pendientes del jugador en el torneo, listos para el correo.
     *
     * @return list<array{label:string, rivals:string, partner:?string, when:string}>
     */
    public function pendingFor(Tournament $tournament, User $user): array
    {
        $matches = TournamentMatch::withoutGlobalScopes()
            ->with(['category', 'group', 'court', 't1p1', 't1p2', 't2p1', 't2p2', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2'])
            ->whereHas('category', fn ($q) => $q->withoutGlobalScopes()->where('tournament_id', $tournament->id))
            ->whereNotIn('status', [MatchStatus::Finished->value, MatchStatus::Walkover->value, MatchStatus::Retired->value, MatchStatus::Bye->value])
            ->where(fn ($q) => $q->where('team1_player1_id', $user->id)->orWhere('team1_player2_id', $user->id)
                ->orWhere('team2_player1_id', $user->id)->orWhere('team2_player2_id', $user->id))
            ->get()
            ->sortBy(fn (TournamentMatch $m) => [$m->scheduled_at?->timestamp ?? PHP_INT_MAX, $m->round, $m->position]);

        return $matches->map(function (TournamentMatch $m) use ($user) {
            $mySide = in_array($user->id, $m->playerIds(1), true) ? 1 : 2;
            $rivalSide = 3 - $mySide;
            $partnerId = collect($m->playerIds($mySide))->first(fn ($id) => $id !== $user->id);
            $partner = $partnerId ? collect([$m->t1p1, $m->t1p2, $m->t2p1, $m->t2p2])->filter()->firstWhere('id', $partnerId)?->name : null;
            $rivals = $m->playerIds($rivalSide) ? $this->fullNames($m, $rivalSide) : 'por definir';
            $court = $m->courtLabel();
            $when = $m->scheduled_at
                ? ucfirst($m->scheduled_at->translatedFormat('l j \d\e F')).', '.$m->scheduled_at->format('H:i').($court ? " · {$court}" : '')
                : 'Horario por confirmar'.($court ? " · {$court}" : '');

            return [
                'label' => $m->category->name.' · '.$m->roundLabel(),
                'rivals' => $rivals,
                'partner' => $partner,
                'when' => $when,
            ];
        })->values()->all();
    }

    protected function fullNames(TournamentMatch $m, int $side): string
    {
        $players = $side === 1 ? [$m->t1p1, $m->t1p2] : [$m->t2p1, $m->t2p2];

        return collect($players)->filter()->pluck('name')->implode(' y ') ?: $m->teamName($side);
    }
}
