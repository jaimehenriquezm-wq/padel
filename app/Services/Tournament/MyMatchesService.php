<?php

namespace App\Services\Tournament;

use App\Enums\MatchStage;
use App\Enums\RegistrationStatus;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Route;

/**
 * «Mis partidos»: lo que un jugador necesita ver de su torneo — próximo partido (día, hora, cancha, lugar),
 * rivales, resultados propios, la tabla de su grupo y su camino en la llave.
 */
class MyMatchesService
{
    public function __construct(protected StandingsService $standings) {}

    /**
     * Bloques del jugador en un torneo (uno por categoría en que juega).
     *
     * @return list<array<string, mixed>>
     */
    public function forTournament(Tournament $tournament, User $user): array
    {
        $categories = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->orderBy('sort')->orderBy('id')->get();

        return $categories->map(fn (TournamentCategory $c) => $this->forCategory($c->setRelation('tournament', $tournament), $user))
            ->filter()->values()->all();
    }

    /**
     * Torneos en curso o con inscripciones abiertas del club en que el jugador participa (para «Mi cuenta»).
     *
     * @return list<array<string, mixed>>
     */
    public function forClub(Club $club, User $user): array
    {
        $categoryIds = TournamentRegistration::withoutGlobalScopes()->where('club_id', $club->id)
            ->whereIn('status', ['pending', 'confirmed', 'waitlist'])
            ->where(fn ($q) => $q->where('player1_id', $user->id)->orWhere('player2_id', $user->id))
            ->pluck('tournament_category_id')
            ->merge(TournamentMatch::withoutGlobalScopes()->where('club_id', $club->id)->where($this->involving($user->id))->pluck('tournament_category_id'))
            ->unique()->all();
        if (! $categoryIds) {
            return [];
        }

        return TournamentCategory::withoutGlobalScopes()->with('tournament')->whereIn('id', $categoryIds)->get()
            ->filter(fn ($c) => $c->tournament && in_array($c->tournament->status->value, ['registration', 'in_progress'], true))
            ->sortBy(fn ($c) => [$c->tournament->starts_on->format('Y-m-d'), $c->sort, $c->id])
            ->map(fn ($c) => $this->forCategory($c, $user))->filter()->values()->all();
    }

    /** @return array<string, mixed>|null */
    public function forCategory(TournamentCategory $c, User $user): ?array
    {
        $reg = TournamentRegistration::withoutGlobalScopes()->with(['player1', 'player2'])->where('tournament_category_id', $c->id)
            ->whereIn('status', ['pending', 'confirmed', 'waitlist'])
            ->where(fn ($q) => $q->where('player1_id', $user->id)->orWhere('player2_id', $user->id))->first();
        $matches = TournamentMatch::withoutGlobalScopes()
            ->with(['court', 'group', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->where('tournament_category_id', $c->id)->where($this->involving($user->id))
            ->orderBy('stage')->orderBy('round')->orderBy('position')->get();
        if (! $reg && $matches->isEmpty()) {
            return null;
        }

        $real = $matches->reject(fn ($m) => $m->status->value === 'bye');
        $pending = $real->reject->isDone()
            ->sortBy(fn ($m) => [$m->scheduled_at ? 0 : 1, $m->scheduled_at?->timestamp ?? 0, $m->stage->value === 'group' ? 0 : 1, $m->round, $m->position])->values();
        $next = $pending->first(fn ($m) => $m->status->value === 'in_play') ?? $pending->first();
        $done = $real->filter->isDone()->sortByDesc(fn ($m) => [$m->finished_at?->timestamp ?? 0, $m->round])->values();
        $partner = $reg && ! $c->isIndividual() ? ($reg->player1_id === $user->id ? $reg->player2 : $reg->player1) : null;
        $tournament = $c->tournament;

        return [
            'tournament' => ['name' => $tournament->name, 'slug' => $tournament->slug, 'venue' => $tournament->venue ?? null],
            'category' => ['id' => $c->id, 'name' => $c->fullName(), 'format' => $c->format->getLabel(), 'is_individual' => $c->isIndividual()],
            'registration' => $reg ? [
                'id' => $reg->id, 'name' => $reg->name(), 'status' => $reg->status->getLabel(),
                'waitlist' => $reg->status === RegistrationStatus::Waitlist, 'balance' => $reg->balance(),
                'looking_for_partner' => (bool) $reg->looking_for_partner && ! $reg->player2_id,
            ] : null,
            'partner' => $partner ? $this->person($partner, $c->club_id, []) : null,
            'drawn' => $matches->isNotEmpty() || TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $c->id)->exists(),
            'next' => $next ? $this->matchRow($next, $user->id, $c) : null,
            'upcoming' => $pending->reject(fn ($m) => $next && $m->id === $next->id)->take(5)->values()->map(fn ($m) => $this->matchRow($m, $user->id, $c, false))->all(),
            'results' => $done->map(fn ($m) => $this->matchRow($m, $user->id, $c, false))->all(),
            'record' => [
                'played' => $done->count(),
                'won' => $done->filter(fn ($m) => $m->winner && (int) $m->winner === $this->side($m, $user->id))->count(),
                'lost' => $done->filter(fn ($m) => $m->winner && (int) $m->winner !== $this->side($m, $user->id))->count(),
            ],
            'group' => $reg ? $this->group($c, $reg) : null,
            'individual' => $c->isIndividual() ? $this->individualRow($c, $user->id, $matches->isNotEmpty()) : null,
            'path' => $reg ? $this->path($matches, $reg) : null,
        ];
    }

    // ── Partes ────────────────────────────────────────────────────────

    /** Partido visto por el jugador: rivales (con foto, categoría y efectividad), compañero, resultado. */
    protected function matchRow(TournamentMatch $m, int $userId, TournamentCategory $c, bool $withStats = true): array
    {
        $side = $this->side($m, $userId);
        $mine = $side === 1 ? [$m->t1p1, $m->t1p2] : [$m->t2p1, $m->t2p2];
        $theirs = $side === 1 ? [$m->t2p1, $m->t2p2] : [$m->t1p1, $m->t1p2];
        $rivals = collect($theirs)->filter()->values();
        $stats = $withStats ? $this->effectiveness($c->club_id, $rivals->pluck('id')->all()) : [];
        $other = $side === 1 ? 2 : 1;

        return [
            'id' => $m->id,
            'round_label' => $m->roundLabel(),
            'stage' => $m->stage->value,
            'status' => ['value' => $m->status->value, 'label' => $m->status->getLabel()],
            'scheduled_at' => $m->scheduled_at?->toIso8601String(),
            'day' => $m->scheduled_at?->translatedFormat('l j \d\e F'),
            'time' => $m->scheduled_at?->format('H:i'),
            'court' => $m->courtLabel(),
            'venue' => $m->court?->venue ?? $c->tournament?->venue ?? null,
            'partner' => collect($mine)->filter()->reject(fn ($u) => $u->id === $userId)->map(fn ($u) => $this->person($u, $c->club_id, []))->values()->first(),
            'rivals_name' => $m->teamName($other),
            'rivals' => $rivals->map(fn ($u) => $this->person($u, $c->club_id, $stats))->all(),
            'score' => $this->scoreFor($m, $side),
            'result' => ! $m->isDone() ? null : ($m->winner === null ? 'draw' : ((int) $m->winner === $side ? 'won' : 'lost')),
        ];
    }

    /** Tabla del grupo del jugador, con su pareja marcada. */
    protected function group(TournamentCategory $c, TournamentRegistration $reg): ?array
    {
        $group = $c->groups()->withoutGlobalScopes()->whereHas('registrations', fn ($q) => $q->where('tournament_registrations.id', $reg->id))->first();
        if (! $group) {
            return null;
        }

        return [
            'name' => $group->name,
            'qualifiers' => $c->format->value === 'groups_knockout' ? (int) $c->qualifiers_per_group : 0,
            'rows' => array_map(fn ($r) => $r + ['mine' => ($r['registration_id'] ?? null) === $reg->id], $this->standings->forGroup($group)),
        ];
    }

    /** Fila del jugador en la tabla individual (americano rotativo, mexicano). */
    protected function individualRow(TournamentCategory $c, int $userId, bool $drawn): ?array
    {
        if (! $drawn) {
            return null;
        }
        $rows = $this->standings->individual($c);
        $row = collect($rows)->firstWhere('user_id', $userId);

        return $row ? $row + ['of' => count($rows)] : null;
    }

    /**
     * Camino en la llave: partidos de eliminación jugados o por jugar, y si sigue en carrera.
     *
     * @return array{steps: list<array<string, mixed>>, alive: bool, champion: bool}|null
     */
    protected function path(Collection $matches, TournamentRegistration $reg): ?array
    {
        $ko = $matches->filter(fn ($m) => in_array($m->stage, [MatchStage::Knockout, MatchStage::Consolation], true)
            && in_array($reg->id, [$m->team1_registration_id, $m->team2_registration_id], true))
            ->sortBy(fn ($m) => [$m->stage === MatchStage::Consolation ? 1 : 0, $m->round])->values();
        if ($ko->isEmpty()) {
            return null;
        }
        $steps = $ko->map(function (TournamentMatch $m) use ($reg) {
            $side = $m->team1_registration_id === $reg->id ? 1 : 2;

            return [
                'id' => $m->id,
                'label' => $m->roundLabel(),
                'rivals' => $m->status->value === 'bye' ? 'Pasa directo' : $m->teamName($side === 1 ? 2 : 1),
                'score' => $m->status->value === 'bye' ? '' : $this->scoreFor($m, $side),
                'result' => $m->status->value === 'bye' ? 'bye' : (! $m->isDone() ? null : ((int) $m->winner === $side ? 'won' : 'lost')),
            ];
        })->all();
        $main = $ko->reject(fn ($m) => $m->stage === MatchStage::Consolation);
        $lostIn = fn ($ms) => $ms->contains(fn ($m) => $m->isDone() && $m->winner
            && (int) $m->winner !== ($m->team1_registration_id === $reg->id ? 1 : 2));
        $consolation = $ko->filter(fn ($m) => $m->stage === MatchStage::Consolation);
        $alive = ! $lostIn($main) || ($consolation->isNotEmpty() && ! $lostIn($consolation));
        $final = $main->last();
        $champion = $final && $final->roundLabel() === 'Final' && $final->isDone() && (int) $final->winner === ($final->team1_registration_id === $reg->id ? 1 : 2);

        return ['steps' => $steps, 'alive' => $alive, 'champion' => $champion];
    }

    /** @param  array<int, int|null>  $stats */
    protected function person(User $u, int $clubId, array $stats): array
    {
        return [
            'id' => $u->id,
            'name' => $u->name,
            'photo' => $u->photoUrl(),
            'category' => $this->categoryOf($clubId, $u->id),
            'effectiveness' => $stats[$u->id] ?? null,
            'profile_url' => Route::has('club.players.show') ? route('club.players.show', ['user' => $u->id]) : null,
        ];
    }

    protected function categoryOf(int $clubId, int $userId): ?string
    {
        return ClubMembership::withoutGlobalScopes()->where('club_id', $clubId)->where('user_id', $userId)->value('category');
    }

    /**
     * % de efectividad en partidos de torneo del club: games (o puntos) ganados ÷ jugados. Misma fórmula que el perfil público.
     *
     * @param  array<int>  $userIds
     * @return array<int, int|null>
     */
    public function effectiveness(int $clubId, array $userIds): array
    {
        if (! $userIds) {
            return [];
        }
        $acc = array_fill_keys($userIds, [0, 0]);
        $cols = ['team1_player1_id', 'team1_player2_id', 'team2_player1_id', 'team2_player2_id'];
        TournamentMatch::withoutGlobalScopes()->where('club_id', $clubId)->whereIn('status', ['finished', 'walkover', 'retired'])
            ->where(fn ($q) => collect($cols)->each(fn ($col) => $q->orWhereIn($col, $userIds)))
            ->get(array_merge($cols, ['team1_games', 'team2_games']))
            ->each(function ($m) use (&$acc) {
                foreach ([1, 2] as $side) {
                    foreach (array_filter([$m->{"team{$side}_player1_id"}, $m->{"team{$side}_player2_id"}]) as $id) {
                        if (isset($acc[$id])) {
                            $acc[$id][0] += $side === 1 ? $m->team1_games : $m->team2_games;
                            $acc[$id][1] += $side === 1 ? $m->team2_games : $m->team1_games;
                        }
                    }
                }
            });

        return array_map(fn ($a) => $a[0] + $a[1] > 0 ? (int) round($a[0] * 100 / ($a[0] + $a[1])) : null, $acc);
    }

    protected function involving(int $userId): \Closure
    {
        return fn ($q) => $q->where('team1_player1_id', $userId)->orWhere('team1_player2_id', $userId)
            ->orWhere('team2_player1_id', $userId)->orWhere('team2_player2_id', $userId);
    }

    protected function side(TournamentMatch $m, int $userId): int
    {
        return in_array($userId, $m->playerIds(1), true) ? 1 : 2;
    }

    /** Marcador desde el lado del jugador («6-4 3-6 10-8»). */
    protected function scoreFor(TournamentMatch $m, int $side): string
    {
        if ($m->status->value === 'walkover') {
            return 'W.O.';
        }

        return trim(collect($m->score ?? [])->map(fn ($s) => $side === 1 ? ($s[0] ?? 0).'-'.($s[1] ?? 0) : ($s[1] ?? 0).'-'.($s[0] ?? 0))->implode('  ')
            .($m->status->value === 'retired' ? ' (ret.)' : ''));
    }
}
