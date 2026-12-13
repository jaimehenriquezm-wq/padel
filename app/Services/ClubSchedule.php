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
        $hours = $this->hoursFor($club, $start);

        return $hours !== null && $start->gte($hours[0]) && $end->lte($hours[1]);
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
