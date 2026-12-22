<?php

namespace App\Support;

use App\Models\Club;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Jornada del club: el día de caja termina a la hora de cierre de la jornada (ajuste «day_cutoff_hour»),
 * no a la medianoche. Con cierre a las 4:00, lo cobrado a la 1:00 del martes cuenta para el lunes.
 * 0 = la jornada coincide con el día calendario.
 */
class BusinessDay
{
    public static function cutoff(Club $club): int
    {
        return max(0, min(12, (int) $club->setting('day_cutoff_hour')));
    }

    /** Fecha (Y-m-d) de la jornada a la que pertenece un momento. */
    public static function of(Club $club, CarbonInterface $at): string
    {
        return CarbonImmutable::instance($at)->subHours(self::cutoff($club))->toDateString();
    }

    /** Jornada en curso. */
    public static function today(Club $club): CarbonImmutable
    {
        return CarbonImmutable::parse(self::of($club, now()));
    }

    /** Inicio de la jornada de una fecha. */
    public static function start(Club $club, CarbonInterface $date): CarbonImmutable
    {
        return CarbonImmutable::instance($date)->startOfDay()->addHours(self::cutoff($club));
    }

    /** Fin de la jornada de una fecha (incluido). */
    public static function end(Club $club, CarbonInterface $date): CarbonImmutable
    {
        return CarbonImmutable::instance($date)->endOfDay()->addHours(self::cutoff($club));
    }

    /** Rango [inicio, fin] de las jornadas entre dos fechas, para whereBetween. */
    public static function range(Club $club, CarbonInterface $from, CarbonInterface $to): array
    {
        return [self::start($club, $from), self::end($club, $to)];
    }
}
