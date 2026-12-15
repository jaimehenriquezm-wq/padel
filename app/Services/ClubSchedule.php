<?php

namespace App\Services;

use App\Models\Club;
use App\Models\OpeningHour;
use App\Models\SpecialDay;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/** Horario efectivo del club para una fecha (los días especiales mandan sobre el horario semanal). */
class ClubSchedule
{
    /** @return array{0: CarbonImmutable, 1: CarbonImmutable}|null  apertura y cierre, o null si cierra */
    public function hoursFor(Club $club, CarbonInterface $date): ?array
    {
        $date = CarbonImmutable::parse($date->format('Y-m-d'));

        $special = SpecialDay::withoutGlobalScopes()->where('club_id', $club->id)->whereDate('date', $date)->first();
        if ($special) {
            if ($special->closed || ! $special->opens_at || ! $special->closes_at) {
                return null;
            }

            return $this->window($date, $special->opens_at, $special->closes_at);
        }

        $hours = OpeningHour::withoutGlobalScopes()->where('club_id', $club->id)->where('weekday', $date->isoWeekday())->first();
        if (! $hours) {
            return $this->window($date, '08:00', '23:00');
        }
        if ($hours->closed || ! $hours->opens_at || ! $hours->closes_at) {
            return null;
        }

        return $this->window($date, $hours->opens_at, $hours->closes_at);
    }

    public function isWithinHours(Club $club, CarbonInterface $start, CarbonInterface $end): bool
    {
        // Un turno de madrugada puede pertenecer al horario del día anterior (clubes que cierran después de medianoche).
        foreach ([$start, $start->copy()->subDay()] as $day) {
            $hours = $this->hoursFor($club, $day);
            if ($hours !== null && $start->gte($hours[0]) && $end->lte($hours[1])) {
                return true;
            }
        }

        return false;
    }

    /**
     * Rango de la «jornada» de una fecha para la grilla: de medianoche (o del cierre de la noche anterior, si pasó
     * de medianoche) hasta la medianoche siguiente (o el cierre de esta noche, si pasa de medianoche).
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public function dayRange(Club $club, CarbonInterface $date): array
    {
        $day = CarbonImmutable::parse($date->format('Y-m-d'));
        $from = $day;
        $to = $day->addDay();
        $previous = $this->hoursFor($club, $day->subDay());
        if ($previous && $previous[1]->gt($day)) {
            $from = $previous[1];
        }
        $hours = $this->hoursFor($club, $day);
        if ($hours && $hours[1]->gt($to)) {
            $to = $hours[1];
        }

        return [$from, $to];
    }

    /** Minutos que el club estuvo abierto en un rango de fechas (para la ocupación). */
    public function openMinutes(Club $club, CarbonInterface $from, CarbonInterface $to): int
    {
        $total = 0;
        for ($d = CarbonImmutable::parse($from->format('Y-m-d')); $d->lte($to); $d = $d->addDay()) {
            if ($h = $this->hoursFor($club, $d)) {
                $total += (int) $h[0]->diffInMinutes($h[1]);
            }
        }

        return $total;
    }

    protected function window(CarbonImmutable $date, string $opens, string $closes): array
    {
        $start = $date->setTimeFromTimeString($opens);
        $end = $date->setTimeFromTimeString($closes);
        if ($end->lte($start)) { // cierra después de medianoche
            $end = $end->addDay();
        }

        return [$start, $end];
    }
}
