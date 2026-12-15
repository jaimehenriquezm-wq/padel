<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Throwable;

/** Fechas que llegan por la URL (?fecha=, ?desde=…): si no se entienden, se usa la fecha por defecto en vez de fallar. */
class SafeDate
{
    public static function parse(mixed $value, CarbonImmutable|string|null $default = null): CarbonImmutable
    {
        $fallback = $default instanceof CarbonImmutable ? $default : CarbonImmutable::parse($default ?? today()->toDateString());
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return $fallback;
        }
        try {
            $date = CarbonImmutable::createFromFormat('!Y-m-d', $value);

            return $date && $date->format('Y-m-d') === $value ? $date : $fallback;
        } catch (Throwable) {
            return $fallback;
        }
    }

    /** Igual que parse(), pero devuelve null si no hay fecha válida (para filtros opcionales). */
    public static function orNull(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return null;
        }
        try {
            $date = CarbonImmutable::createFromFormat('!Y-m-d', $value);

            return $date && $date->format('Y-m-d') === $value ? $date : null;
        } catch (Throwable) {
            return null;
        }
    }
}
