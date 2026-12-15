<?php

namespace App\Services\Tournament;

use App\Enums\BlockReason;
use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Services\ReservationService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Programa partidos en canchas y horarios: recorre los turnos disponibles en orden y asigna
 * cada partido al primer turno libre sin que un jugador juegue dos partidos a la vez,
 * con un descanso mínimo entre partidos. Bloquea la cancha en la grilla de reservas.
 */
class SchedulingService
{
    /** Orden de las fases al programar: grupos y rondas primero, luego la llave (y su consolación, ronda a ronda). */
    protected const STAGE_ORDER = ['group' => 0, 'americano' => 0, 'knockout' => 1, 'consolation' => 1];

    public function __construct(protected ReservationService $reservations) {}

    /**
     * @param  array<int>  $courtIds
     * @return array{scheduled:int, unscheduled:int}
     */
    public function schedule(Tournament $tournament, array $courtIds, string $date, string $from, string $to, int $slotMinutes = 60, int $restMinutes = 0, ?array $categoryIds = null): array
    {
        $courts = Court::withoutGlobalScopes()->where('club_id', $tournament->club_id)->whereIn('id', $courtIds)->ordered()->get();
        if ($courts->isEmpty()) {
            throw new BusinessRuleException('Elige al menos una cancha.');
        }
        $start = CarbonImmutable::parse("$date $from");
        $end = CarbonImmutable::parse("$date $to");
        if ($end->lte($start)) {
            $end = $end->addDay();
        }

        // Sólo categorías de este torneo, aunque el formulario mande otras.
        $ownIds = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->pluck('id');
        $targetIds = $categoryIds ? $ownIds->intersect(array_map('intval', $categoryIds))->values() : $ownIds;
        if ($targetIds->isEmpty()) {
            throw new BusinessRuleException('Elige al menos una categoría del torneo.');
        }

        $all = TournamentMatch::withoutGlobalScopes()->whereIn('tournament_category_id', $ownIds)->get();
        // Partidos que alimentan a cada partido (ganador o perdedor) y hora de término de los ya programados.
        $feeders = [];
        $endOf = [];
        foreach ($all as $f) {
            foreach ([$f->next_match_id, $f->loser_next_match_id] as $to) {
                if ($to) {
                    $feeders[$to][] = $f;
                }
            }
            if ($f->scheduled_at) {
                $endOf[$f->id] = CarbonImmutable::parse($f->scheduled_at)->addMinutes($f->duration_minutes ?: $slotMinutes);
            }
        }

        $matches = TournamentMatch::withoutGlobalScopes()->with('category')
            ->whereIn('tournament_category_id', $targetIds)
            ->whereNull('scheduled_at')
            ->whereNotIn('status', [MatchStatus::Bye->value, MatchStatus::Finished->value, MatchStatus::Walkover->value,
                MatchStatus::Retired->value, MatchStatus::InPlay->value])
            ->get()
            ->sortBy(fn (TournamentMatch $m) => [self::STAGE_ORDER[$m->stage->value] ?? 9, $m->round, $m->stage === MatchStage::Consolation ? 1 : 0, $m->tournament_category_id, $m->position])
            ->values();

        // Ocupación existente de jugadores (partidos ya programados ese día)
        $busy = [];
        $all->filter(fn ($m) => $m->scheduled_at && $m->scheduled_at->toDateString() === $start->toDateString())
            ->each(function ($m) use (&$busy) {
                foreach ($m->allPlayerIds() as $p) {
                    $busy[$p][] = [$m->scheduled_at, $m->scheduled_at->copy()->addMinutes($m->duration_minutes)];
                }
            });

        // Un partido no puede empezar antes de que terminen (más el descanso) los partidos que lo alimentan.
        $feedersDone = function (TournamentMatch $m, CarbonImmutable $t) use (&$feeders, &$endOf, $restMinutes): bool {
            foreach ($feeders[$m->id] ?? [] as $f) {
                if ($f->isDone()) {
                    continue;
                }
                $end = $endOf[$f->id] ?? null;
                if (! $end || $t->lt($end->addMinutes($restMinutes))) {
                    return false;
                }
            }

            return true;
        };

        $scheduled = 0;
        $queue = $matches->all();
        DB::transaction(function () use (&$queue, &$scheduled, &$busy, &$endOf, $feedersDone, $courts, $start, $end, $slotMinutes, $restMinutes, $tournament) {
            for ($t = $start; $t->addMinutes($slotMinutes)->lte($end) && $queue; $t = $t->addMinutes($slotMinutes)) {
                $slotEnd = $t->addMinutes($slotMinutes);
                foreach ($courts as $court) {
                    if (! $this->reservations->isAvailable($court, $t, $slotEnd)) {
                        continue;
                    }
                    foreach ($queue as $k => $m) {
                        $players = $m->allPlayerIds();
                        // Partidos de llave sin equipos aún: se programan igual, después de sus partidos de origen.
                        if (! $feedersDone($m, $t) || $this->conflicts($players, $t, $slotEnd, $busy, $restMinutes)) {
                            continue;
                        }
                        $block = CourtBlock::create([
                            'club_id' => $tournament->club_id,
                            'court_id' => $court->id,
                            'starts_at' => $t,
                            'ends_at' => $slotEnd,
                            'reason' => BlockReason::Tournament,
                            'notes' => $tournament->name.' · '.$m->category->name,
                            'tournament_id' => $tournament->id,
                        ]);
                        $ready = $m->playerIds(1) && $m->playerIds(2);
                        $m->update([
                            'court_id' => $court->id,
                            'scheduled_at' => $t,
                            'duration_minutes' => $slotMinutes,
                            'court_block_id' => $block->id,
                            'status' => $m->isDone() ? $m->status : ($ready ? MatchStatus::Scheduled : MatchStatus::Pending),
                        ]);
                        foreach ($players as $p) {
                            $busy[$p][] = [$t, $slotEnd];
                        }
                        $endOf[$m->id] = $slotEnd;
                        unset($queue[$k]);
                        $scheduled++;
                        break;
                    }
                }
            }
        });

        return ['scheduled' => $scheduled, 'unscheduled' => count($queue)];
    }

    /** Asigna cancha y hora a un partido a mano (mueve su bloqueo). */
    public function assign(TournamentMatch $match, int $courtId, string $datetime, ?int $minutes = null): TournamentMatch
    {
        $court = Court::withoutGlobalScopes()->where('club_id', $match->club_id)->findOrFail($courtId);
        $start = CarbonImmutable::parse($datetime);
        $minutes ??= $match->duration_minutes ?: 60;
        $end = $start->addMinutes($minutes);

        return DB::transaction(function () use ($match, $court, $start, $end, $minutes) {
            if ($match->court_block_id) {
                CourtBlock::withoutGlobalScopes()->whereKey($match->court_block_id)->delete();
            }
            $this->reservations->assertAvailable($court, $start, $end);
            $block = CourtBlock::create([
                'club_id' => $match->club_id, 'court_id' => $court->id, 'starts_at' => $start, 'ends_at' => $end,
                'reason' => BlockReason::Tournament, 'notes' => $match->category->tournament->name.' · '.$match->category->name,
                'tournament_id' => $match->category->tournament_id,
            ]);
            $ready = $match->playerIds(1) && $match->playerIds(2);
            $match->update([
                'court_id' => $court->id, 'scheduled_at' => $start, 'duration_minutes' => $minutes, 'court_block_id' => $block->id,
                'status' => $match->isDone() ? $match->status : ($ready ? MatchStatus::Scheduled : MatchStatus::Pending),
            ]);

            return $match;
        });
    }

    public function unschedule(TournamentMatch $match): void
    {
        if ($match->court_block_id) {
            CourtBlock::withoutGlobalScopes()->whereKey($match->court_block_id)->delete();
        }
        $match->update(['court_id' => null, 'scheduled_at' => null, 'court_block_id' => null,
            'status' => $match->isDone() ? $match->status : MatchStatus::Pending]);
    }

    protected function conflicts(array $players, CarbonImmutable $start, CarbonImmutable $end, array $busy, int $rest): bool
    {
        foreach ($players as $p) {
            foreach ($busy[$p] ?? [] as [$s, $e]) {
                if ($start->lt($e->copy()->addMinutes($rest)) && $end->gt($s->copy()->subMinutes($rest))) {
                    return true;
                }
            }
        }

        return false;
    }
}
