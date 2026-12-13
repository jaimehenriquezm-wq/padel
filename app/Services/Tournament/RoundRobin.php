<?php

namespace App\Services\Tournament;

/** Todos contra todos por el método del círculo: cada fecha, cada equipo juega una vez (o descansa si son impares). */
class RoundRobin
{
    /**
     * @param  array<int>  $teams
     * @return array<int, array<int, array{0:int, 1:int}>> fechas → partidos
     */
    public static function rounds(array $teams): array
    {
        $teams = array_values($teams);
        if (count($teams) < 2) {
            return [];
        }
        if (count($teams) % 2 === 1) {
            $teams[] = null;
        }
        $n = count($teams);
        $rounds = [];
        for ($r = 0; $r < $n - 1; $r++) {
            $matches = [];
            for ($i = 0; $i < $n / 2; $i++) {
                $a = $teams[$i];
                $b = $teams[$n - 1 - $i];
                if ($a !== null && $b !== null) {
                    $matches[] = $r % 2 === 0 ? [$a, $b] : [$b, $a];
                }
            }
            $rounds[] = $matches;
            // rota todos menos el primero
            $fixed = array_shift($teams);
            array_unshift($teams, array_pop($teams));
            array_unshift($teams, $fixed);
        }

        return $rounds;
    }
}
