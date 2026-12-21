<?php

namespace App\Support;

use App\Models\Club;

/**
 * Categorías de jugador. Cada club define sus escalas (ajuste «category_scales»), de la mejor a la más baja:
 * por ejemplo «Varones: 1ª … 6ª» y «Damas: Damas A … Damas D». Sin ajuste, una sola escala 1ª … 6ª.
 *
 * Para comparar, cada categoría se traduce a una «clave» = escala × 100 + posición (1 = la mejor de su escala):
 * «3ª» → 3, «Damas B» → 102. Las reglas (promedio de la pareja, títulos, ascensos) operan dentro de una escala.
 * Un texto que no está en ninguna escala vale el primer número que contenga («4ª Varones» → 4); sin número, no restringe.
 */
class PlayerCategory
{
    /** Largo de la escala por defecto. */
    public const MAX = 6;

    public const SCALE = 100;

    public const GENDERS = ['any', 'male', 'female'];

    /** @return list<array{name: string, gender: string, levels: list<string>}> */
    public static function defaultScales(): array
    {
        return [['name' => 'Categorías', 'gender' => 'any', 'levels' => array_map(fn ($n) => $n.'ª', range(1, self::MAX))]];
    }

    /** @return list<array{name: string, gender: string, levels: list<string>}> */
    public static function scales(?Club $club = null): array
    {
        $club ??= app(CurrentClub::class)->get();
        $out = [];
        foreach ((array) ($club?->setting('category_scales') ?? []) as $s) {
            $levels = array_values(array_unique(array_filter(array_map(fn ($l) => trim((string) $l), (array) ($s['levels'] ?? [])), 'strlen')));
            if (! $levels) {
                continue;
            }
            $gender = (string) ($s['gender'] ?? 'any');
            $out[] = [
                'name' => trim((string) ($s['name'] ?? '')) ?: 'Categorías',
                'gender' => in_array($gender, self::GENDERS, true) ? $gender : 'any',
                'levels' => array_slice($levels, 0, self::SCALE - 1),
            ];
        }

        return $out ?: self::defaultScales();
    }

    /** Todas las categorías del club, en orden («No sé» = sin categoría). */
    public static function options(?Club $club = null): array
    {
        return array_values(array_unique(array_merge(...array_map(fn ($s) => $s['levels'], self::scales($club)))));
    }

    /**
     * Grupos para los selectores («Varones: 1ª…6ª», «Damas: Damas A…D»).
     *
     * @return list<array{name: string, gender: string, levels: list<string>}>
     */
    public static function groups(?Club $club = null): array
    {
        return self::scales($club);
    }

    /** Clave de una categoría (ver arriba); null si no restringe. */
    public static function number(?string $category, ?Club $club = null): ?int
    {
        if ($category === null || trim($category) === '') {
            return null;
        }
        $needle = mb_strtolower(trim($category));
        foreach (self::scales($club) as $i => $scale) {
            foreach ($scale['levels'] as $j => $level) {
                if (mb_strtolower($level) === $needle) {
                    return $i * self::SCALE + $j + 1;
                }
            }
        }
        if (! preg_match('/\d+/', $category, $m)) {
            return null;
        }
        $n = (int) $m[0];

        return $n > 0 && $n < self::SCALE ? $n : null;
    }

    /** Nombre de la categoría de una clave («Damas B» para 102). */
    public static function label(int $key, ?Club $club = null): string
    {
        $scale = self::scales($club)[intdiv($key, self::SCALE)] ?? null;
        $pos = $key % self::SCALE;

        return $scale['levels'][$pos - 1] ?? $pos.'ª';
    }

    /** Clave de la categoría más baja de la escala de esta clave (para el cálculo de «una pareja posible»). */
    public static function lowest(int $key, ?Club $club = null): int
    {
        $i = intdiv($key, self::SCALE);
        $scale = self::scales($club)[$i] ?? null;

        return $i * self::SCALE + ($scale ? count($scale['levels']) : self::MAX);
    }

    /** ¿Es la mejor categoría de su escala? (no hay a dónde subir). */
    public static function isTop(int $key): bool
    {
        return $key % self::SCALE <= 1;
    }

    /** Rama de la escala de esta clave: male, female o any. */
    public static function genderOf(int $key, ?Club $club = null): string
    {
        return self::scales($club)[intdiv($key, self::SCALE)]['gender'] ?? 'any';
    }

    /**
     * Clave de una categoría de damas llevada a la escala de varones de $level («Damas B» → 5 si Damas A equivale a 4ª).
     * Más abajo de la última vale como la última. null si no son damas y varones o el club no las compara.
     */
    public static function womenAsMen(int $key, int $level, Club $club): ?int
    {
        $top = (int) $club->setting('women_top_equals');
        if ($top <= 0 || self::genderOf($key, $club) !== 'female' || self::genderOf($level, $club) !== 'male') {
            return null;
        }

        return min(intdiv($level, self::SCALE) * self::SCALE + $top + $key % self::SCALE - 1, self::lowest($level, $club));
    }

    public static function sameScale(int $a, int $b): bool
    {
        return intdiv($a, self::SCALE) === intdiv($b, self::SCALE);
    }

    /** ¿Existe esta clave en las escalas del club? */
    public static function exists(int $key, ?Club $club = null): bool
    {
        $scale = self::scales($club)[intdiv($key, self::SCALE)] ?? null;
        $pos = $key % self::SCALE;

        return $scale !== null && $pos >= 1 && $pos <= count($scale['levels']);
    }
}
