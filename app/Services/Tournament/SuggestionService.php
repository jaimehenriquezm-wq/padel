<?php

namespace App\Services\Tournament;

use App\Enums\MatchStatus;
use App\Models\Court;
use App\Models\TournamentMatch;
use Carbon\CarbonImmutable;

/**
 * Sugerencias para un partido que quedó sin horario (hasta 3):
 *  a) «Pídele a {pareja} que juegue…»: turno libre que sólo choca con la restricción de una pareja (la más flexible primero);
 *  b) «Mueve {otro partido} a … y este partido toma su turno»: intercambio válido para ambos;
 *  c) turno libre fuera de las jornadas elegidas.
 * Cada una trae los datos para aplicarla (ruta admin.matches.suggestion).
 */
class SuggestionService
{
    protected const MAX = 3;

    /** Horario amplio para buscar turnos fuera de las jornadas (las canchas propias además exigen el horario del club). */
    protected const OUTSIDE_FROM = '08:00';

    protected const OUTSIDE_TO = '23:30';

    public function __construct(protected AvailabilityService $availability) {}

    /** @return list<array{type:string, text:string, apply:array}> */
    public function forMatch(ScheduleBoard $board, TournamentMatch $m): array
    {
        $m = $board->matches[$m->id] ?? $m;
        $cells = $this->freeCells($board);
        $by = ['ask' => $this->ask($board, $m, $cells), 'swap' => $this->swaps($board, $m, $cells), 'outside' => $this->outside($board, $m)];

        // Una de cada clase primero; luego se completa hasta 3 en el mismo orden.
        $out = [];
        foreach ($by as $type => $list) {
            if ($list) {
                $out[] = array_shift($by[$type]);
            }
        }
        foreach ($by as $list) {
            foreach ($list as $s) {
                if (count($out) >= self::MAX) {
                    break 2;
                }
                $out[] = $s;
            }
        }

        return array_slice($out, 0, self::MAX);
    }

    /**
     * Turnos libres dentro de las jornadas: [[Court, inicio, fin], ...] en orden de hora.
     *
     * @return list<array{0:Court,1:CarbonImmutable,2:CarbonImmutable}>
     */
    public function freeCells(ScheduleBoard $board): array
    {
        $out = [];
        foreach ($board->slotTimes() as $t) {
            $e = $t->addMinutes($board->slot);
            if ($board->inFreeBlock($t, $e)) {
                continue;
            }
            foreach ($board->courts as $court) {
                if ($board->courtFree($court, $t, $e)) {
                    $out[] = [$court, $t, $e];
                }
            }
        }

        return $out;
    }

    /** a) Turnos donde sólo una pareja tiene una restricción. */
    protected function ask(ScheduleBoard $board, TournamentMatch $m, array $cells): array
    {
        $found = [];
        foreach ($cells as [$court, $s, $e]) {
            if (! $board->feedersDone($m, $s) || ! $board->playersFree($m->allPlayerIds(), $s, $e)) {
                continue;
            }
            $conflicts = $board->restrictionConflicts($m, $s, $e);
            if (count($conflicts) !== 1) {
                continue;
            }
            $side = array_key_first($conflicts);
            $reg = $conflicts[$side];
            $found[] = ['flex' => $board->restrictionCount($m, $side), 'at' => $s, 'reg' => $reg->id, 'data' => [
                'type' => 'ask',
                'text' => "Pídele a {$reg->name()} que juegue el {$this->when($s)} en {$court->label()}.",
                'apply' => ['kind' => 'assign', 'court_id' => $court->id, 'scheduled_at' => $s->format('Y-m-d H:i'), 'minutes' => $board->slot, 'force' => true],
            ]];
        }
        usort($found, fn ($a, $b) => [$a['flex'], $a['at']] <=> [$b['flex'], $b['at']]);

        // No repetir la misma pareja: mejor ofrecer alternativas distintas.
        return collect($found)->unique('reg')->take(self::MAX)->pluck('data')->values()->all();
    }

    /** b) Intercambios: otro partido programado se mueve a un turno libre y este toma su lugar. */
    protected function swaps(ScheduleBoard $board, TournamentMatch $m, array $cells): array
    {
        $out = [];
        $others = collect($board->matches)->filter(fn (TournamentMatch $o) => $o->id !== $m->id && $o->scheduled_at && $o->court_id
            && ! $o->isDone() && $o->status !== MatchStatus::InPlay && $board->courtById($o->court_id))
            ->sortBy('scheduled_at');
        foreach ($others as $o) {
            $s = CarbonImmutable::parse($o->scheduled_at);
            $dur = $o->duration_minutes ?: $board->slot;
            $e = $s->addMinutes($dur);
            // Este partido en el turno del otro.
            if (! $board->feedersDone($m, $s) || ! $board->playersFree($m->allPlayerIds(), $s, $e, [$o->id])
                || $board->restrictionConflicts($m, $s, $e) || ! $board->dependentsOk($m, $e)) {
                continue;
            }
            // El otro en un turno libre, contando que este ya ocupa el turno del otro.
            $extra = [];
            foreach ($m->allPlayerIds() as $p) {
                $extra[$p][] = [$s, $e, $m->id];
            }
            foreach ($cells as [$court, $fs, $fe]) {
                $fe = $fs->addMinutes($dur);
                if (! $board->inDays($fs, $fe) || ($fe->ne($fs->addMinutes($board->slot)) && ! $board->courtFree($court, $fs, $fe))) {
                    continue;
                }
                if (! $o->court) {
                    continue; // sin cancha no hay turno que intercambiar
                }
                if (! $board->feedersDone($o, $fs, [$m->id => $e]) || ! $board->playersFree($o->allPlayerIds(), $fs, $fe, [$o->id], $extra)
                    || $board->restrictionConflicts($o, $fs, $fe) || ! $board->dependentsOk($o, $fe)) {
                    continue;
                }
                $out[] = [
                    'type' => 'swap',
                    'text' => "Mueve {$this->teams($o)} ({$o->category->name}) al {$this->when($fs)} en {$court->label()} y este partido toma su turno: {$this->when($s)} en {$o->court->label()}.",
                    'apply' => ['kind' => 'swap', 'other_match_id' => $o->id, 'other_court_id' => $court->id, 'other_scheduled_at' => $fs->format('Y-m-d H:i'),
                        'court_id' => $o->court_id, 'scheduled_at' => $s->format('Y-m-d H:i'), 'minutes' => $dur],
                ];
                break;
            }
            if (count($out) >= self::MAX) {
                break;
            }
        }

        return $out;
    }

    /** c) Turnos libres en los días del torneo, fuera de las jornadas elegidas, que cumplen todo. */
    protected function outside(ScheduleBoard $board, TournamentMatch $m): array
    {
        $out = [];
        $days = collect($board->tournament->days())
            ->merge(collect($board->days)->map(fn ($d) => $d[0]->format('Y-m-d')))->unique()->sort()->values();
        foreach ($days as $date) {
            $from = CarbonImmutable::parse($date.' '.self::OUTSIDE_FROM);
            $to = CarbonImmutable::parse($date.' '.self::OUTSIDE_TO);
            for ($s = $from; $s->addMinutes($board->slot)->lte($to); $s = $s->addMinutes(30)) {
                $e = $s->addMinutes($board->slot);
                if ($s->isPast() || $this->overlapsDays($board, $s, $e) || $board->inFreeBlock($s, $e)) {
                    continue;
                }
                if (! $board->feedersDone($m, $s) || ! $board->playersFree($m->allPlayerIds(), $s, $e)
                    || $board->restrictionConflicts($m, $s, $e)) {
                    continue;
                }
                foreach ($board->courts as $court) {
                    if ($board->courtFree($court, $s, $e)) {
                        $out[] = [
                            'type' => 'outside',
                            'text' => "Prográmalo el {$this->when($s)} en {$court->label()}, fuera de las jornadas elegidas.",
                            'apply' => ['kind' => 'assign', 'court_id' => $court->id, 'scheduled_at' => $s->format('Y-m-d H:i'), 'minutes' => $board->slot, 'force' => false],
                        ];
                        // Un horario por turno y sin solaparse con el anterior: así las alternativas son de horas distintas.
                        $s = $s->addMinutes(max(0, $board->slot - 30));
                        break;
                    }
                }
                if (count($out) >= self::MAX) {
                    return $out;
                }
            }
        }

        return $out;
    }

    protected function overlapsDays(ScheduleBoard $board, CarbonImmutable $s, CarbonImmutable $e): bool
    {
        foreach ($board->days as [$ds, $de]) {
            if ($s->lt($de) && $e->gt($ds)) {
                return true;
            }
        }

        return false;
    }

    /** «sáb 20 a las 10:30» */
    protected function when(CarbonImmutable $t): string
    {
        return $this->availability->dayLabel($t->format('Y-m-d')).' a las '.$t->format('H:i');
    }

    protected function teams(TournamentMatch $m): string
    {
        return $m->teamName(1).' vs '.$m->teamName(2);
    }
}
