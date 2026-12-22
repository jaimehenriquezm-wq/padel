<?php

namespace App\Services\Tournament;

use App\Enums\BlockReason;
use App\Enums\CourtStatus;
use App\Enums\MatchStage;
use App\Enums\MatchStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentGroup;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\ReservationService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Programa partidos en canchas y horarios. Recorre las jornadas elegidas (una o varias por día) en orden y asigna
 * cada partido al primer turno libre respetando: cancha libre (reservas y bloqueos), jugadores sin otro partido
 * (más el descanso), partidos de origen terminados antes, restricciones horarias de ambas parejas y bloques libres.
 * Bloquea la cancha en la grilla de reservas (salvo en canchas temporales de otros clubes).
 * Lo que no cabe queda sin horario, con sugerencias para resolverlo (SuggestionService).
 */
class SchedulingService
{
    /** Orden de las fases al programar: grupos y rondas primero, luego la llave (y su consolación, ronda a ronda). */
    protected const STAGE_ORDER = ['group' => 0, 'americano' => 0, 'knockout' => 1, 'consolation' => 1];

    /** Sugerencias que se calculan al programar (las demás se piden por partido). */
    protected const SUGGEST_LIMIT = 12;

    public function __construct(
        protected ReservationService $reservations,
        protected AvailabilityService $availability,
    ) {}

    /**
     * Forma corta: una sola jornada.
     *
     * @param  array<int>  $courtIds
     * @return array{scheduled:int, unscheduled:int, unplaced:list<array>}
     */
    public function schedule(Tournament $tournament, array $courtIds, string $date, string $from, string $to, int $slotMinutes = 60, int $restMinutes = 0, ?array $categoryIds = null): array
    {
        return $this->plan($tournament, [
            'court_ids' => $courtIds, 'days' => [['date' => $date, 'from' => $from, 'to' => $to]],
            'slot_minutes' => $slotMinutes, 'rest_minutes' => $restMinutes, 'category_ids' => $categoryIds, 'free_blocks' => [],
        ]);
    }

    /**
     * @param  array{court_ids:array<int>, days:list<array{date:string,from:string,to:string}>, slot_minutes:int, rest_minutes?:int,
     *               category_ids?:?array<int>, free_blocks?:list<array{date:string,from:string,to:string}>}  $o
     * @return array{scheduled:int, unscheduled:int, unplaced:list<array{match_id:int, label:string, suggestions:list<array>}>}
     */
    public function plan(Tournament $tournament, array $o, bool $withSuggestions = true): array
    {
        $o = $this->cleanOptions($tournament, $o);
        $board = $this->board($tournament, $o);

        // Sólo categorías de este torneo, aunque el formulario mande otras.
        $ownIds = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->pluck('id');
        $targetIds = $o['category_ids'] ? $ownIds->intersect($o['category_ids'])->values() : $ownIds;
        if ($targetIds->isEmpty()) {
            throw new BusinessRuleException('Elige al menos una categoría del torneo.');
        }

        // Dentro de cada ronda van primero los partidos con más restricciones: así toman los pocos horarios que les sirven.
        $queue = collect($board->matches)
            ->filter(fn (TournamentMatch $m) => $targetIds->contains($m->tournament_category_id) && $this->schedulable($m))
            ->sortBy(fn (TournamentMatch $m) => [self::STAGE_ORDER[$m->stage->value] ?? 9, $m->round, $m->stage === MatchStage::Consolation ? 1 : 0,
                -($board->restrictionCount($m, 1) + $board->restrictionCount($m, 2)), $m->tournament_category_id, $m->position])
            ->values()->all();
        $groupsUntil = $o['groups_until'] ? CarbonImmutable::parse($o['groups_until']) : null;

        $scheduled = 0;
        DB::transaction(function () use (&$queue, &$scheduled, $board, $tournament, $o, $groupsUntil) {
            foreach ($board->slotTimes() as $t) {
                if (! $queue) {
                    break;
                }
                $end = $t->addMinutes($board->slot);
                if ($board->inFreeBlock($t, $end)) {
                    continue;
                }
                foreach ($board->courts as $court) {
                    if (! $board->courtFree($court, $t, $end)) {
                        continue;
                    }
                    foreach ($queue as $k => $m) {
                        if ($groupsUntil && $this->isGroupStage($m) && $end->gt($groupsUntil)) {
                            continue;
                        }
                        // Partidos de llave sin equipos aún: se programan igual, después de sus partidos de origen.
                        if (! $board->feedersDone($m, $t) || ! $board->playersFree($m->allPlayerIds(), $t, $end)
                            || $board->restrictionConflicts($m, $t, $end)) {
                            continue;
                        }
                        $this->persist($m, $court, $t, $board->slot, $tournament);
                        $board->occupy($m, $court->id, $t, $end);
                        unset($queue[$k]);
                        $scheduled++;
                        break;
                    }
                }
            }
            $tournament->update(['schedule_options' => $o]);
        });

        $board->forgetCells();
        $unplaced = [];
        $suggester = app(SuggestionService::class);
        foreach (array_values($queue) as $i => $m) {
            $unplaced[] = [
                'match_id' => $m->id,
                'label' => $this->matchLabel($m),
                'suggestions' => $withSuggestions && $i < self::SUGGEST_LIMIT ? $suggester->forMatch($board, $m) : null,
            ];
        }

        return ['scheduled' => $scheduled, 'unscheduled' => count($queue), 'unplaced' => $unplaced];
    }

    /** Arma el estado de programación con las opciones dadas (o las últimas usadas en el torneo). */
    public function board(Tournament $tournament, ?array $o = null): ScheduleBoard
    {
        $o = $this->cleanOptions($tournament, $o ?? $this->options($tournament));
        $courts = $this->courtsFor($tournament, $o['court_ids']);
        if ($courts->isEmpty()) {
            throw new BusinessRuleException('Elige al menos una cancha.');
        }

        return new ScheduleBoard($tournament, $courts, $o['slot_minutes'], $o['rest_minutes'], $o['days'], $o['free_blocks'],
            $this->reservations, $this->availability);
    }

    /**
     * Prueba la programación sin guardar nada: cuántos partidos caben y hasta cuándo quedaría cada día.
     *
     * @return array{scheduled:int, unscheduled:int, summary:array}
     */
    public function simulate(Tournament $tournament, array $o): array
    {
        DB::beginTransaction();
        try {
            $r = $this->plan($tournament, $o, false);
            $summary = $this->summary($tournament);
        } finally {
            DB::rollBack();
        }

        return ['scheduled' => $r['scheduled'], 'unscheduled' => $r['unscheduled'], 'summary' => $summary];
    }

    /**
     * Planilla resumida de la programación: partidos por día (desde y hasta qué hora, por fase),
     * cuándo termina la fase de grupos y cuántos partidos quedan sin horario.
     */
    public function summary(Tournament $tournament): array
    {
        $catIds = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->pluck('id');
        $matches = TournamentMatch::withoutGlobalScopes()->whereIn('tournament_category_id', $catIds)
            ->where('status', '!=', MatchStatus::Bye->value)->get();
        $scheduled = $matches->whereNotNull('scheduled_at');
        $endOf = fn (TournamentMatch $m) => CarbonImmutable::parse($m->scheduled_at)->addMinutes($m->duration_minutes ?: 60);
        $days = $scheduled->groupBy(fn ($m) => CarbonImmutable::parse($m->scheduled_at)->toDateString())->sortKeys()
            ->map(function ($list, $date) use ($endOf) {
                $first = $list->min('scheduled_at');
                $last = $list->sortByDesc('scheduled_at')->first();

                return [
                    'date' => $date,
                    'label' => app(AvailabilityService::class)->dayLabel($date),
                    'count' => $list->count(),
                    'from' => CarbonImmutable::parse($first)->format('H:i'),
                    'to' => $endOf($last)->format('H:i'),
                    'groups' => $list->filter(fn ($m) => $this->isGroupStage($m))->count(),
                    'knockout' => $list->reject(fn ($m) => $this->isGroupStage($m))->count(),
                ];
            })->values();
        $groupEnd = $scheduled->filter(fn ($m) => $this->isGroupStage($m))->map($endOf)->max();
        $pending = $matches->whereNull('scheduled_at');

        return [
            'total' => $matches->count(),
            'scheduled' => $scheduled->count(),
            'days' => $days->all(),
            'groups_end' => $groupEnd ? app(AvailabilityService::class)->dayLabel($groupEnd->toDateString()).' '.$groupEnd->format('H:i') : null,
            'groups_end_at' => $groupEnd?->format('Y-m-d H:i'),
            'unscheduled_groups' => $pending->filter(fn ($m) => $this->isGroupStage($m))->count(),
            'unscheduled_knockout' => $pending->reject(fn ($m) => $this->isGroupStage($m))->count(),
        ];
    }

    /**
     * Choques de restricciones de la fase de grupos, por categoría y grupo: las parejas con restricciones y los partidos
     * que no tienen ningún horario posible (o muy pocos) dentro de las jornadas guardadas, para resolverlos antes de programar.
     *
     * @return array<int, list<array{group:string, pairs:list<array{id:int, name:string, text:string}>, matches:list<array{id:int, label:string, options:int}>}>>
     */
    public function restrictionReport(Tournament $tournament): array
    {
        $o = $this->cleanOptions($tournament, $this->options($tournament));
        try {
            $board = $this->board($tournament, $o);
        } catch (BusinessRuleException) {
            return [];
        }
        $until = $o['groups_until'] ? CarbonImmutable::parse($o['groups_until']) : null;
        $slots = array_values(array_filter($board->slotTimes(), function ($t) use ($board, $until) {
            $end = $t->addMinutes($board->slot);

            return ! $board->inFreeBlock($t, $end) && (! $until || $end->lte($until));
        }));
        $availability = app(AvailabilityService::class);

        $out = [];
        $groups = TournamentGroup::withoutGlobalScopes()->with('registrations.player1', 'registrations.player2')
            ->whereIn('tournament_category_id', TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->pluck('id'))
            ->orderBy('sort')->get();
        foreach ($groups as $g) {
            $matches = [];
            foreach ($board->matches as $m) {
                if ($m->tournament_group_id !== $g->id || $m->isDone()) {
                    continue;
                }
                $options = 0;
                foreach ($slots as $t) {
                    if (! $board->restrictionConflicts($m, $t, $t->addMinutes($board->slot))) {
                        $options++;
                    }
                }
                if ($options <= 2) {
                    $matches[] = ['id' => $m->id, 'label' => $m->teamName(1).' vs '.$m->teamName(2), 'options' => $options];
                }
            }
            $pairs = $g->registrations->filter(fn ($r) => $r->unavailability)->map(fn ($r) => [
                'id' => $r->id, 'name' => $r->name(), 'text' => (string) $availability->describe($r->unavailability),
            ])->values()->all();
            if ($pairs || $matches) {
                $out[$g->tournament_category_id][] = ['group' => $g->name, 'pairs' => $pairs, 'matches' => $matches];
            }
        }

        return $out;
    }

    public function isGroupStage(TournamentMatch $m): bool
    {
        return in_array($m->stage, [MatchStage::Group, MatchStage::Americano], true);
    }

    /** Últimas opciones de programación del torneo o, si no hay, una jornada por día de 09:00 a 22:00 con todas las canchas. */
    public function options(Tournament $tournament): array
    {
        $saved = $tournament->schedule_options ?? [];

        return [
            'court_ids' => $saved['court_ids'] ?? $this->courtsFor($tournament)->pluck('id')->all(),
            'days' => $saved['days'] ?? array_map(fn ($d) => ['date' => $d, 'from' => '09:00', 'to' => '22:00'], $tournament->days()),
            'slot_minutes' => (int) ($saved['slot_minutes'] ?? 90),
            'rest_minutes' => (int) ($saved['rest_minutes'] ?? 0),
            'category_ids' => $saved['category_ids'] ?? null,
            'free_blocks' => $saved['free_blocks'] ?? [],
            'groups_until' => $saved['groups_until'] ?? null,
        ];
    }

    /**
     * Canchas que puede usar el torneo: las activas del club y las temporales de otros clubes agregadas a este torneo.
     *
     * @return Collection<int, Court>
     */
    public function courtsFor(Tournament $tournament, ?array $ids = null): Collection
    {
        $own = Court::withoutGlobalScopes()->where('club_id', $tournament->club_id)->whereNull('deleted_at')
            ->where('status', CourtStatus::Active->value)
            ->where(fn ($q) => $q->whereNull('tournament_id')->orWhere('tournament_id', $tournament->id))
            ->when($ids !== null, fn ($q) => $q->whereIn('id', array_map('intval', $ids)))
            ->orderByRaw('tournament_id is not null')->orderBy('sort')->orderBy('name')->get();

        return $own->values();
    }

    /**
     * Asigna cancha y hora a un partido a mano (mueve su bloqueo).
     * Rechaza si un jugador ya juega a esa hora; si choca con una restricción horaria, sólo con $force («Lo acordé con la pareja»).
     */
    public function assign(TournamentMatch $match, int $courtId, string $datetime, ?int $minutes = null, bool $force = false): TournamentMatch
    {
        $tournament = $match->category->tournament;
        $court = $this->courtsFor($tournament)->firstWhere('id', $courtId)
            ?? Court::withoutGlobalScopes()->where('club_id', $match->club_id)->whereNull('tournament_id')->find($courtId);
        if (! $court) {
            throw new BusinessRuleException('Esa cancha no está disponible para este torneo.');
        }
        $start = CarbonImmutable::parse($datetime);
        $minutes ??= $match->duration_minutes ?: 60;
        $end = $start->addMinutes($minutes);

        // Jugadores con otro partido del torneo a esa hora.
        $board = new ScheduleBoard($tournament, collect([$court]), $minutes, 0, [], [], $this->reservations, $this->availability);
        $fresh = $board->matches[$match->id] ?? $match;
        foreach ($fresh->allPlayerIds() as $p) {
            if (! $board->playersFree([$p], $start, $end, [$match->id])) {
                $other = collect($board->busy[$p])->first(fn ($b) => $b[2] !== $match->id && $start->lt($b[1]) && $end->gt($b[0]));
                $om = $other ? $board->matches[$other[2]] : null;
                $name = User::find($p)?->name ?? 'Un jugador';
                throw new BusinessRuleException("{$name} ya juega a esa hora".($om
                    ? ': '.$this->matchLabel($om).' ('.$om->scheduled_at->format('H:i').($om->court ? ' en '.$om->court->label() : '').').'
                    : '.'));
            }
        }

        $conflicts = $board->restrictionConflicts($fresh, $start, $end);
        if ($conflicts && ! $force) {
            $r = reset($conflicts);
            $item = $this->availability->conflict($r->unavailability, $start, $end);
            throw new BusinessRuleException("{$r->name()} no puede jugar a esa hora ({$this->availability->describeOne($item)}). "
                .'Si lo acordaste con la pareja, marca «Lo acordé con la pareja».');
        }

        return DB::transaction(function () use ($match, $court, $start, $end, $minutes, $board, $conflicts, $tournament) {
            if ($match->court_block_id) {
                CourtBlock::withoutGlobalScopes()->whereKey($match->court_block_id)->delete();
                $match->court_block_id = null;
            }
            if ($court->isTemporary()) {
                if (! $board->courtFree($court, $start, $end, [$match->id])) {
                    throw new BusinessRuleException("La cancha {$court->label()} ya tiene otro partido a esa hora.");
                }
            } else {
                $this->reservations->assertAvailable($court, $start, $end);
            }
            $this->persist($match, $court, $start, $minutes, $tournament);
            if ($conflicts) {
                AuditLog::record('match.scheduled_forced', $match, 'Programado fuera de la disponibilidad de '
                    .collect($conflicts)->map->name()->implode(' y ').' (lo acordaron con la pareja): '
                    .$this->matchLabel($match).' · '.$start->format('d/m H:i').' en '.$court->label());
            }

            return $match;
        });
    }

    /** Intercambio sugerido: el otro partido pasa a un turno libre y este toma su turno. */
    public function swap(TournamentMatch $match, TournamentMatch $other, int $otherCourtId, string $otherAt): void
    {
        if (! $other->scheduled_at || ! $other->court_id || $other->isDone() || $other->status === MatchStatus::InPlay) {
            throw new BusinessRuleException('La programación cambió: vuelve a pedir las sugerencias.');
        }
        if ($other->category->tournament_id !== $match->category->tournament_id) {
            abort(404);
        }
        $slotCourt = $other->court_id;
        $slotAt = $other->scheduled_at->format('Y-m-d H:i');
        $minutes = $other->duration_minutes ?: 60;
        DB::transaction(function () use ($match, $other, $otherCourtId, $otherAt, $slotCourt, $slotAt, $minutes) {
            $this->unschedule($other);
            $this->assign($match->fresh(), $slotCourt, $slotAt, $minutes);
            $this->assign($other->fresh(), $otherCourtId, $otherAt, $minutes);
            AuditLog::record('match.swapped', $match, 'Intercambio de horario: '.$this->matchLabel($match).' toma el turno de '.$this->matchLabel($other));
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

    /** Agrega una cancha de otro club que sólo existe para este torneo. */
    public function addVenueCourt(Tournament $tournament, string $name, string $venue): Court
    {
        $sort = 1000 + $tournament->venueCourts()->count();

        return Court::create([
            'club_id' => $tournament->club_id, 'tournament_id' => $tournament->id, 'name' => trim($name), 'venue' => trim($venue),
            'sort' => $sort, 'durations' => [60, 90, 120], 'status' => CourtStatus::Active,
        ]);
    }

    /** Quita una cancha temporal: sólo si no tiene partidos asignados. */
    public function removeVenueCourt(Court $court): void
    {
        if (! $court->isTemporary()) {
            throw new BusinessRuleException('Sólo se pueden quitar aquí las canchas de otros clubes.');
        }
        if (TournamentMatch::withoutGlobalScopes()->where('court_id', $court->id)->exists()) {
            throw new BusinessRuleException("La cancha {$court->label()} tiene partidos asignados: cámbialos de cancha antes de quitarla.");
        }
        $court->forceDelete();
    }

    /** «4ª · Grupo A · Fecha 1 · Pérez / Soto vs Rojas / Díaz» */
    public function matchLabel(TournamentMatch $m): string
    {
        return collect([$m->category?->name, $m->roundLabel(), $m->teamName(1).' vs '.$m->teamName(2)])->filter()->implode(' · ');
    }

    public function schedulable(TournamentMatch $m): bool
    {
        return ! $m->scheduled_at && ! in_array($m->status, [MatchStatus::Bye, MatchStatus::Finished, MatchStatus::Walkover,
            MatchStatus::Retired, MatchStatus::InPlay], true);
    }

    /** Guarda el horario del partido y, en canchas propias, bloquea la grilla de reservas. */
    protected function persist(TournamentMatch $m, Court $court, CarbonImmutable $start, int $minutes, Tournament $tournament): void
    {
        $blockId = null;
        if (! $court->isTemporary()) {
            $blockId = CourtBlock::create([
                'club_id' => $tournament->club_id,
                'court_id' => $court->id,
                'starts_at' => $start,
                'ends_at' => $start->addMinutes($minutes),
                'reason' => BlockReason::Tournament,
                'notes' => $tournament->name.' · '.$m->category->name,
                'tournament_id' => $tournament->id,
            ])->id;
        }
        $ready = $m->playerIds(1) && $m->playerIds(2);
        $m->update([
            'court_id' => $court->id,
            'scheduled_at' => $start,
            'duration_minutes' => $minutes,
            'court_block_id' => $blockId,
            'status' => $m->isDone() ? $m->status : ($ready ? MatchStatus::Scheduled : MatchStatus::Pending),
        ]);
    }

    /** Normaliza las opciones: horas HH:MM, jornadas válidas y ordenadas. */
    protected function cleanOptions(Tournament $tournament, array $o): array
    {
        $range = function (array $list, string $what) {
            $out = [];
            foreach ($list as $d) {
                if (blank($d['date'] ?? null) || blank($d['from'] ?? null) || blank($d['to'] ?? null)) {
                    continue;
                }
                $from = substr((string) $d['from'], 0, 5);
                $to = substr((string) $d['to'], 0, 5);
                if ($from === $to) {
                    throw new BusinessRuleException("Revisa {$what}: «desde» y «hasta» no pueden ser iguales.");
                }
                $out[] = ['date' => CarbonImmutable::parse($d['date'])->format('Y-m-d'), 'from' => $from, 'to' => $to];
            }
            usort($out, fn ($a, $b) => [$a['date'], $a['from']] <=> [$b['date'], $b['from']]);

            return $out;
        };
        $days = $range($o['days'] ?? [], 'las jornadas');
        if (! $days) {
            throw new BusinessRuleException('Agrega al menos una jornada (día, desde y hasta).');
        }

        return [
            'court_ids' => array_values(array_map('intval', $o['court_ids'] ?? [])),
            'days' => $days,
            'slot_minutes' => max(15, (int) ($o['slot_minutes'] ?? 60)),
            'rest_minutes' => max(0, (int) ($o['rest_minutes'] ?? 0)),
            'category_ids' => isset($o['category_ids']) && $o['category_ids'] ? array_values(array_map('intval', $o['category_ids'])) : null,
            'free_blocks' => $range($o['free_blocks'] ?? [], 'los bloques libres'),
            // Hora tope de la fase de grupos: después de esa hora solo se programan partidos de llave.
            'groups_until' => blank($o['groups_until'] ?? null) ? null : CarbonImmutable::parse($o['groups_until'])->format('Y-m-d H:i'),
        ];
    }
}
