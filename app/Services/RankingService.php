<?php

namespace App\Services;

use App\Enums\CategoryFormat;
use App\Enums\MatchStage;
use App\Enums\StageReached;
use App\Enums\TournamentStatus;
use App\Enums\TournamentType;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\RankingPoint;
use App\Models\RankingPointRule;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Services\Tournament\EligibilityService;
use App\Services\Tournament\StandingsService;
use App\Support\PlayerCategory;
use Illuminate\Support\Facades\DB;

/** Ranking del club: puntos por ronda alcanzada, con caducidad. */
class RankingService
{
    /** Puntos vigentes por jugador (para sembrar y armar parejas). */
    public function pointsFor(int $clubId, array $userIds, ?string $level = null, ?string $gender = null): array
    {
        if (! $userIds) {
            return [];
        }

        return RankingPoint::withoutGlobalScopes()->valid()
            ->where('club_id', $clubId)->whereIn('user_id', $userIds)
            ->when($level, fn ($q) => $q->where('level', $level))
            ->selectRaw('user_id, SUM(points) as total')->groupBy('user_id')
            ->pluck('total', 'user_id')->map(fn ($v) => (int) $v)->all();
    }

    /** Tabla del ranking para una categoría y género. */
    public function table(Club $club, ?string $level = null, ?string $gender = null, int $limit = 200): array
    {
        $rows = RankingPoint::withoutGlobalScopes()->valid()->with('user')
            ->where('club_id', $club->id)
            ->when($level, fn ($q) => $q->where('level', $level))
            ->when($gender, fn ($q) => $q->where('gender', $gender))
            ->selectRaw('user_id, SUM(points) as total, COUNT(DISTINCT tournament_id) as tournaments, MAX(awarded_on) as last_on')
            ->groupBy('user_id')->orderByDesc('total')->limit($limit)->get();

        $position = 0;
        $prev = null;
        $out = [];
        foreach ($rows as $i => $r) {
            if ($r->total !== $prev) {
                $position = $i + 1;
                $prev = $r->total;
            }
            $out[] = [
                'position' => $position,
                'user_id' => $r->user_id,
                'name' => $r->user?->name,
                'photo' => $r->user?->photoUrl(),
                'points' => (int) $r->total,
                'tournaments' => (int) $r->tournaments,
                'last_on' => $r->last_on,
            ];
        }

        return $out;
    }

    /** Niveles que tienen puntos (para los filtros del ranking). */
    public function levels(Club $club): array
    {
        return RankingPoint::withoutGlobalScopes()->valid()->where('club_id', $club->id)
            ->whereNotNull('level')->distinct()->orderBy('level')->pluck('level')->all();
    }

    public function ensureDefaultRules(Club $club): void
    {
        foreach (RankingPointRule::DEFAULTS as $type => $rules) {
            foreach ($rules as $stage => $points) {
                RankingPointRule::withoutGlobalScopes()->firstOrCreate(
                    ['club_id' => $club->id, 'tournament_type' => $type, 'stage_reached' => $stage],
                    ['points' => $points]
                );
            }
        }
    }

    /** Asigna los puntos de un torneo (idempotente: rehace los puntos de ese torneo). */
    public function award(Tournament $tournament): int
    {
        if (! $tournament->awards_ranking) {
            return 0;
        }
        $club = $tournament->club;
        $this->ensureDefaultRules($club);
        $type = $tournament->type === TournamentType::Americano ? 'americano' : 'tournament';
        $rules = RankingPointRule::withoutGlobalScopes()->where('club_id', $club->id)->where('tournament_type', $type)
            ->pluck('points', 'stage_reached')->all();
        $expires = today()->addMonths((int) $club->setting('ranking_validity_months'));

        $count = 0;
        DB::transaction(function () use ($tournament, $rules, $expires, &$count) {
            RankingPoint::withoutGlobalScopes()->where('tournament_id', $tournament->id)->delete();
            foreach ($tournament->categories as $category) {
                // Los puntos se escalan según cuántas parejas jugaron la categoría (ajuste «ranking_size_scale»).
                // y por el multiplicador del torneo (p. ej. puntos dobles en invierno).
                $percent = $this->sizePercent($tournament->club, $this->teamsPlayed($category)) * $this->multiplier($tournament) / 100;
                foreach ($this->stagesReached($category) as $userId => $stage) {
                    $points = (int) round(((int) ($rules[$stage->value] ?? 0)) * $percent / 100);
                    if ($points <= 0) {
                        continue;
                    }
                    RankingPoint::create([
                        'club_id' => $tournament->club_id,
                        'user_id' => $userId,
                        'tournament_id' => $tournament->id,
                        'tournament_category_id' => $category->id,
                        'level' => $category->level,
                        'gender' => $category->gender,
                        'points' => $points,
                        'stage_reached' => $stage,
                        'reason' => $tournament->name.' · '.$category->name,
                        'awarded_on' => $tournament->ends_on ?? today(),
                        'expires_on' => $expires,
                    ]);
                    $count++;
                }
            }
        });
        AuditLog::record('ranking.awarded', $tournament, "Puntos de ranking asignados ({$count})");

        return $count;
    }

    /**
     * Porcentaje de los puntos según el tamaño de la categoría: la fila de mayor «min_teams» que se alcanza.
     * Sin escala configurada (lista vacía) siempre es 100 %; con menos parejas que la primera fila, se usa la primera.
     */
    public function sizePercent(Club $club, int $teams): int
    {
        $scale = collect((array) $club->setting('ranking_size_scale'))
            ->map(fn ($r) => ['min_teams' => (int) ($r['min_teams'] ?? 0), 'percent' => (int) ($r['percent'] ?? 100)])
            ->sortBy('min_teams')->values();
        if ($scale->isEmpty()) {
            return 100;
        }
        $row = $scale->last(fn ($r) => $r['min_teams'] <= $teams) ?? $scale->first();

        return max(0, $row['percent']);
    }

    /**
     * Parejas que jugaron la categoría (las que aparecen en el cuadro; antes del sorteo, las inscritas vigentes).
     * En americano individual y mexicano cuentan los jugadores divididos por dos.
     */
    public function teamsPlayed(TournamentCategory $category): int
    {
        $matches = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)->get();
        if ($category->isIndividual()) {
            $players = $matches->isNotEmpty()
                ? $matches->flatMap(fn (TournamentMatch $m) => $m->allPlayerIds())->unique()->count()
                : $category->activeRegistrations()->count();

            return intdiv($players, 2);
        }
        if ($matches->isNotEmpty()) {
            return $matches->flatMap(fn (TournamentMatch $m) => [$m->team1_registration_id, $m->team2_registration_id])->filter()->unique()->count();
        }

        return $category->activeRegistrations()->count();
    }

    /**
     * Puntos que recibe el campeón de la categoría con las parejas que hay ahora (para mostrar en el torneo).
     *
     * @return array{points: int, base: int, percent: int, teams: int, multiplier: int}|null null si el torneo no suma ranking
     */
    public function championPoints(TournamentCategory $category): ?array
    {
        $tournament = $category->tournament;
        if (! $tournament->awards_ranking) {
            return null;
        }
        $club = $tournament->club;
        $type = $tournament->type === TournamentType::Americano ? 'americano' : 'tournament';
        $base = (int) (RankingPointRule::withoutGlobalScopes()->where('club_id', $club->id)->where('tournament_type', $type)
            ->where('stage_reached', StageReached::Champion->value)->value('points') ?? RankingPointRule::DEFAULTS[$type]['champion']);
        $teams = $this->teamsPlayed($category);
        $percent = $this->sizePercent($club, $teams);
        $multiplier = $this->multiplier($tournament);

        return ['points' => (int) round($base * $percent / 100 * $multiplier / 100), 'base' => $base, 'percent' => $percent, 'teams' => $teams, 'multiplier' => $multiplier];
    }

    /** Porcentaje de puntos que entrega el torneo: 100 normal, 200 puntos dobles. */
    public function multiplier(Tournament $tournament): int
    {
        return max(0, (int) ($tournament->ranking_multiplier ?? 100));
    }

    /** Ronda alcanzada por cada jugador de la categoría. @return array<int, StageReached> */
    public function stagesReached(TournamentCategory $category): array
    {
        $all = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)->get();
        // Una categoría que nunca se sorteó no reparte puntos, y sólo cuenta quien aparece en el cuadro
        // (p. ej. no la lista de espera que subió después del sorteo).
        if ($all->isEmpty()) {
            return [];
        }
        $inDraw = array_flip($all->flatMap(fn (TournamentMatch $m) => $m->allPlayerIds())->unique()->all());

        return array_intersect_key($this->stagesFromMatches($category), $inDraw);
    }

    /** @return array<int, StageReached> */
    protected function stagesFromMatches(TournamentCategory $category): array
    {
        $out = [];
        $regs = $category->activeRegistrations()->get();
        foreach ($regs as $r) {
            foreach ($r->playerIds() as $pid) {
                $out[$pid] = StageReached::Participation;
            }
        }

        if (in_array($category->format, [CategoryFormat::Knockout, CategoryFormat::GroupsKnockout], true)) {
            $ko = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $category->id)
                ->where('stage', MatchStage::Knockout->value)->get();
            if ($category->format === CategoryFormat::GroupsKnockout) {
                foreach ($regs as $r) {
                    foreach ($r->playerIds() as $pid) {
                        $out[$pid] = StageReached::Group;
                    }
                }
            }
            $maxRound = (int) $ko->max('round');
            foreach ($ko as $m) {
                $fromEnd = $maxRound - $m->round;
                $loserStage = match ($fromEnd) {
                    0 => StageReached::Finalist,
                    1 => StageReached::Semifinal,
                    2 => StageReached::Quarterfinal,
                    3 => StageReached::RoundOf16,
                    default => null,
                };
                foreach ([1, 2] as $side) {
                    $players = $m->playerIds($side);
                    $reached = $m->winner && $m->winner === $side
                        ? ($fromEnd === 0 ? StageReached::Champion : null)
                        : $loserStage;
                    if (! $m->winner) {
                        $reached = $loserStage;
                    }
                    foreach ($players as $pid) {
                        if ($reached && $this->better($reached, $out[$pid] ?? StageReached::Participation)) {
                            $out[$pid] = $reached;
                        }
                    }
                }
            }

            return $out;
        }

        // Formatos por tabla: la posición define la ronda equivalente.
        $standings = app(StandingsService::class);
        $rows = $category->isIndividual() ? $standings->individual($category) : $standings->forCategory($category);
        foreach ($rows as $row) {
            $stage = match (true) {
                $row['position'] === 1 => StageReached::Champion,
                $row['position'] === 2 => StageReached::Finalist,
                $row['position'] <= 4 => StageReached::Semifinal,
                $row['position'] <= 8 => StageReached::Quarterfinal,
                default => StageReached::Participation,
            };
            $ids = isset($row['user_id']) ? [$row['user_id']] : ($regs->firstWhere('id', $row['registration_id'])?->playerIds() ?? []);
            foreach ($ids as $pid) {
                $out[$pid] = $stage;
            }
        }

        return $out;
    }

    protected function better(StageReached $a, StageReached $b): bool
    {
        $rank = array_flip(array_map(fn ($c) => $c->value, StageReached::cases()));

        return $rank[$a->value] < $rank[$b->value];
    }

    /**
     * Sugerencias de ascenso: jugadores bloqueados por títulos en su propia categoría (regla «titles_to_promote»)
     * y, además, quienes suman muchos puntos en su nivel.
     *
     * @return array<int, array{user_id: int, name: string, category: string, level: string, reason: string, promote_to: ?string, level_number: ?int}>
     */
    public function promotionSuggestions(Club $club, int $threshold = 150): array
    {
        $eligibility = app(EligibilityService::class);
        $out = [];
        $members = ClubMembership::with('user')->where('club_id', $club->id)->whereNotNull('category')->get();
        $champions = RankingPoint::withoutGlobalScopes()->where('club_id', $club->id)->where('stage_reached', StageReached::Champion->value)
            ->distinct()->pluck('user_id')->all();
        foreach ($members->whereIn('user_id', $champions) as $m) {
            $number = PlayerCategory::number($m->category, $club);
            foreach ($eligibility->locks($club, $m->user) as $lock) {
                if ($lock['level'] === $number) {
                    $out[$m->user_id] = ['user_id' => $m->user_id, 'name' => $m->user->name, 'category' => $m->category, 'level' => $lock['label'],
                        'level_number' => $lock['level'], 'promote_to' => $lock['promote_to'],
                        'reason' => "Ganó {$lock['titles']} torneos de {$lock['label']}"];
                }
            }
        }
        foreach ($this->levels($club) as $level) {
            foreach ($this->table($club, $level) as $row) {
                if ($row['points'] < $threshold) {
                    break;
                }
                $m = $members->firstWhere('user_id', $row['user_id']);
                if ($m && $m->category === $level && ! isset($out[$m->user_id])) {
                    $n = PlayerCategory::number($level, $club);
                    $out[$m->user_id] = ['user_id' => $m->user_id, 'name' => $row['name'], 'category' => $m->category, 'level' => $level,
                        'level_number' => $n, 'promote_to' => $n && ! PlayerCategory::isTop($n) ? PlayerCategory::label($n - 1, $club) : null,
                        'reason' => "Suma {$row['points']} puntos en {$level}"];
                }
            }
        }

        return array_values($out);
    }

    /** Quita los puntos de un torneo que se reabre (deja de estar finalizado). */
    public function revoke(Tournament $tournament): void
    {
        $n = RankingPoint::withoutGlobalScopes()->where('tournament_id', $tournament->id)->delete();
        foreach ($tournament->categories()->withoutGlobalScopes()->where('tournament_id', $tournament->id)->get() as $category) {
            $category->update(['status' => $category->matches()->withoutGlobalScopes()->exists() ? 'drawn' : 'registration']);
        }
        if ($n) {
            AuditLog::record('ranking.revoked', $tournament, "Puntos de ranking quitados al reabrir el torneo ({$n})");
        }
    }

    public function closeTournament(Tournament $tournament): int
    {
        $tournament->update(['status' => TournamentStatus::Finished]);
        $tournament->categories()->update(['status' => 'finished']);

        return $this->award($tournament);
    }
}
