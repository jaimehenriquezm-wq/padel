<?php

namespace App\Support;

/**
 * Categorías de jugador («1ª» la mejor … «6ª»). El número es el primero que aparece en el texto;
 * un texto sin número («Abierta», «D») no restringe.
 */
class PlayerCategory
{
    public const MAX = 6;

    /** Opciones que declara el jugador al registrarse o inscribirse («No sé» = sin categoría). */
    public static function options(): array
    {
        return array_map(fn ($n) => self::label($n), range(1, self::MAX));
    }

    public static function number(?string $category): ?int
    {
        if ($category === null || ! preg_match('/\d+/', $category, $m)) {
            return null;
        }
        $n = (int) $m[0];

        return $n > 0 ? $n : null;
    }

    public static function label(int $number): string
    {
        return $number.'ª';
    }
}
