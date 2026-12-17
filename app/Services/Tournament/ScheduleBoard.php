<?php

namespace App\Services\Tournament;

use App\Models\Court;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Services\ReservationService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Estado de la programación de un torneo en memoria: jornadas, canchas, ocupación de jugadores y canchas,
 * partidos de origen y restricciones horarias. Lo usan el programador automático y las sugerencias.
 */
class ScheduleBoard
{
    /** @var array<int, TournamentMatch> todos los partidos del torneo */
    public array $matches = [];

    /** @var array<int, list<TournamentMatch>> partidos que alimentan a cada partido */
    public array $feeders = [];

    /** @var array<int, list<int>> partidos a los que alimenta cada partido */
    public array $dependents = [];

    /** @var array<int, CarbonImmutable> término de cada partido programado */
    public array $endOf = [];

    /** @var array<int, list<array{0:CarbonImmutable,1:CarbonImmutable,2:int}>> ocupación por jugador */
    public array $busy = [];

    /** @var array<int, list<array{0:CarbonImmutable,1:CarbonImmutable,2:int}>> ocupación de canchas temporales */
    public array $courtUse = [];

    /** @var list<array{0:CarbonImmutable,1:CarbonImmutable}> */
    public array $days = [];

    /** @var list<array{0:CarbonImmutable,1:CarbonImmutable}> */
    public array $freeBlocks = [];

    /** @var array<int, array<int, TournamentRegistration>> */
    protected array $regsById = [];

    /** @var array<int, array<int, array<int, TournamentRegistration>>> categoría → jugador → inscripción */
    protected array $regsByPlayer = [];

    protected array $cellCache = [];

    protected array $restrictionCache = [];

    /**
     * @param  Collection<int, Court>  $courts
     */
    public function __construct(
        public Tournament $tournament,
        public Collection $courts,
        public int $slot,
        public int $rest,
        array $days,
        array $freeBlocks,
        protected ReservationService $reservations,
        protected AvailabilityService $availability,
    ) {
        $this->days = $this->ranges($days);
        usort($this->days, fn ($a, $b) => $a[0] <=> $b[0]);
        $this->freeBlocks = $this->ranges($freeBlocks);

        $catIds = $tournament->categories()->withoutGlobalScopes()->pluck('id');
        $all = TournamentMatch::withoutGlobalScopes()->with(['category', 'court', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->whereIn('tournament_category_id', $catIds)->get();
        foreach ($all as $m) {
            $this->matches[$m->id] = $m;
            foreach ([$m->next_match_id, $m->loser_next_match_id] as $to) {
                if ($to) {
                    $this->feeders[$to][] = $m;
                    $this->dependents[$m->id][] = $to;
                }
            }
            if ($m->scheduled_at) {
                $s = CarbonImmutable::parse($m->scheduled_at);
                $this->occupy($m, $m->court_id, $s, $s->addMinutes($m->duration_minutes ?: $slot));
            }
        }

        foreach (TournamentRegistration::withoutGlobalScopes()->whereIn('tournament_category_id', $catIds)
            ->whereIn('status', ['pending', 'confirmed'])->get() as $r) {
            $this->regsById[$r->id] = $r;
            foreach ($r->playerIds() as $p) {
                $this->regsByPlayer[$r->tournament_category_id][$p] = $r;
            }
        }
    }

    /** Registra en memoria que el partido ocupa a sus jugadores y su cancha. */
    public function occupy(TournamentMatch $m, ?int $courtId, CarbonImmutable $s, CarbonImmutable $e): void
    {
        foreach ($m->allPlayerIds() as $p) {
            $this->busy[$p][] = [$s, $e, $m->id];
        }
        if ($courtId) {
            $this->courtUse[$courtId][] = [$s, $e, $m->id];
        }
        $this->endOf[$m->id] = $e;
        unset($this->cellCache[$courtId.'|'.$s->getTimestamp().'|'.$e->getTimestamp()]);
    }

    /** Horarios de inicio dentro de las jornadas elegidas, en orden. */
    public function slotTimes(): array
    {
        $out = [];
        foreach ($this->days as [$start, $end]) {
            for ($t = $start; $t->addMinutes($this->slot)->lte($end); $t = $t->addMinutes($this->slot)) {
                $out[] = $t;
            }
        }

        return $out;
    }

    public function inFreeBlock(CarbonImmutable $s, CarbonImmutable $e): bool
    {
        foreach ($this->freeBlocks as [$fs, $fe]) {
            if ($s->lt($fe) && $e->gt($fs)) {
                return true;
            }
        }

        return false;
    }

    public function inDays(CarbonImmutable $s, CarbonImmutable $e): bool
    {
        foreach ($this->days as [$ds, $de]) {
            if ($s->gte($ds) && $e->lte($de)) {
                return true;
            }
        }

        return false;
    }

    /** ¿La cancha está libre? Las propias, según reservas y bloqueos; las temporales, según los partidos del torneo. */
    public function courtFree(Court $court, CarbonImmutable $s, CarbonImmutable $e, array $ignoreMatchIds = []): bool
    {
        if ($court->isTemporary()) {
            foreach ($this->courtUse[$court->id] ?? [] as [$us, $ue, $mid]) {
                if (! in_array($mid, $ignoreMatchIds, true) && $s->lt($ue) && $e->gt($us)) {
                    return false;
                }
            }

            return true;
        }
        $key = $court->id.'|'.$s->getTimestamp().'|'.$e->getTimestamp();

        return $this->cellCache[$key] ??= $this->reservations->isAvailable($court, $s, $e);
    }

    public function forgetCells(): void
    {
        $this->cellCache = [];
    }

    /**
     * ¿Algún jugador ya juega (más el descanso) en ese rango?
     *
     * @param  list<array{0:CarbonImmutable,1:CarbonImmutable,2:int}>  $extra  ocupación hipotética adicional (para intercambios)
     */
    public function playersFree(array $players, CarbonImmutable $s, CarbonImmutable $e, array $ignoreMatchIds = [], array $extra = []): bool
    {
        foreach ($players as $p) {
            foreach (array_merge($this->busy[$p] ?? [], $extra[$p] ?? []) as [$bs, $be, $mid]) {
                if (in_array($mid, $ignoreMatchIds, true)) {
                    continue;
                }
                if ($s->lt($be->addMinutes($this->rest)) && $e->gt($bs->subMinutes($this->rest))) {
                    return false;
                }
            }
        }

        return true;
    }

    /** Los partidos que alimentan a este deben terminar (más el descanso) antes de que empiece. */
    public function feedersDone(TournamentMatch $m, CarbonImmutable $t, array $endOverride = []): bool
    {
        foreach ($this->feeders[$m->id] ?? [] as $f) {
            if ($f->isDone()) {
                continue;
            }
            $end = $endOverride[$f->id] ?? $this->endOf[$f->id] ?? null;
            if (! $end || $t->lt($end->addMinutes($this->rest))) {
                return false;
            }
        }

        return true;
    }

    /** Los partidos que dependen de este y ya tienen horario deben seguir quedando después. */
    public function dependentsOk(TournamentMatch $m, CarbonImmutable $end, array $ignoreMatchIds = []): bool
    {
        foreach ($this->dependents[$m->id] ?? [] as $d) {
            $dep = $this->matches[$d] ?? null;
            if (! $dep || ! $dep->scheduled_at || in_array($d, $ignoreMatchIds, true)) {
                continue;
            }
            if (CarbonImmutable::parse($dep->scheduled_at)->lt($end->addMinutes($this->rest))) {
                return false;
            }
        }

        return true;
    }

    /**
     * Inscripciones de cada lado del partido.
     *
     * @return array{1: list<TournamentRegistration>, 2: list<TournamentRegistration>}
     */
    public function sides(TournamentMatch $m): array
    {
        return $this->restrictionCache[$m->id] ??= $this->availability->forMatch(
            $m, $this->regsById, $this->regsByPlayer[$m->tournament_category_id] ?? []
        );
    }

    /**
     * Lados del partido cuya restricción horaria choca con el rango: [lado => inscripción que no puede].
     *
     * @return array<int, TournamentRegistration>
     */
    public function restrictionConflicts(TournamentMatch $m, CarbonImmutable $s, CarbonImmutable $e): array
    {
        $out = [];
        foreach ($this->sides($m) as $side => $regs) {
            foreach ($regs as $r) {
                if ($this->availability->conflict($r->unavailability, $s, $e)) {
                    $out[$side] = $r;
                    break;
                }
            }
        }

        return $out;
    }

    /** Cuántas restricciones tiene un lado (para preferir a la pareja más flexible). */
    public function restrictionCount(TournamentMatch $m, int $side): int
    {
        return collect($this->sides($m)[$side])->sum(fn ($r) => count($r->unavailability ?? []));
    }

    public function courtById(int $id): ?Court
    {
        return $this->courts->firstWhere('id', $id);
    }

    /**
     * @param  array<array{date:string, from:string, to:string}>  $items
     * @return list<array{0:CarbonImmutable,1:CarbonImmutable}>
     */
    protected function ranges(array $items): array
    {
        $out = [];
        foreach ($items as $i) {
            $s = CarbonImmutable::parse($i['date'].' '.$i['from']);
            $e = CarbonImmutable::parse($i['date'].' '.$i['to']);
            if ($e->lte($s)) {
                $e = $e->addDay();
            }
            $out[] = [$s, $e];
        }

        return $out;
    }
}
