<?php

namespace App\Services\Tournament;

/**
 * Arma la primera ronda de una llave de eliminación con cabezas de serie.
 * - El tamaño es la potencia de 2 siguiente (2, 4, 8, 16, 32, 64).
 * - Las posiciones siguen el orden estándar: el 1 y el 2 en extremos opuestos, 1 vs último, etc.
 * - Los cupos que faltan son «byes» y les tocan a las mejores cabezas de serie.
 * - Opcionalmente evita que dos equipos del mismo grupo se crucen en la primera ronda.
 */
class BracketBuilder
{
    public static function sizeFor(int $teams): int
    {
        $size = 2;
        while ($size < $teams) {
            $size *= 2;
        }

        return $size;
    }

    /** Orden de siembra para una llave de tamaño N: [1, N, N/2+1, N/2, ...] (posición → número de siembra). */
    public static function seedOrder(int $size): array
    {
        $order = [1, 2];
        while (count($order) < $size) {
            $n = count($order) * 2;
            $next = [];
            foreach ($order as $s) {
                $next[] = $s;
                $next[] = $n + 1 - $s;
            }
            $order = $next;
        }

        return $order;
    }

    /**
     * @param  array<int|null>  $seededTeams  equipos ordenados por siembra (índice 0 = cabeza de serie 1)
     * @param  array<int, string>  $groupOf  equipo → grupo de origen (para evitar cruces del mismo grupo)
     * @return array<int, array{0: ?int, 1: ?int}> partidos de primera ronda, en orden de llave
     */
    public function firstRound(array $seededTeams, array $groupOf = []): array
    {
        $teams = array_values($seededTeams);
        $size = self::sizeFor(max(2, count($teams)));
        $order = self::seedOrder($size);

        $slots = array_map(fn ($seed) => $teams[$seed - 1] ?? null, $order);
        $pairs = array_chunk($slots, 2);

        if ($groupOf) {
            $pairs = $this->avoidSameGroup($pairs, $groupOf);
        }

        return array_map(fn ($p) => [$p[0], $p[1] ?? null], $pairs);
    }

    /** Intercambia el segundo equipo de un cruce conflictivo con el de otro cruce sin conflicto. */
    protected function avoidSameGroup(array $pairs, array $groupOf): array
    {
        $same = fn ($a, $b) => $a !== null && $b !== null && isset($groupOf[$a], $groupOf[$b]) && $groupOf[$a] === $groupOf[$b];

        for ($pass = 0; $pass < 3; $pass++) {
            $changed = false;
            foreach ($pairs as $i => $p) {
                if (! $same($p[0], $p[1])) {
                    continue;
                }
                // Busca primero en la otra mitad de la llave, luego en cualquier lado.
                $candidates = array_keys($pairs);
                usort($candidates, fn ($a, $b) => abs($b - $i) <=> abs($a - $i));
                foreach ($candidates as $j) {
                    if ($j === $i || $pairs[$j][1] === null) {
                        continue;
                    }
                    if (! $same($p[0], $pairs[$j][1]) && ! $same($pairs[$j][0], $p[1])) {
                        [$pairs[$i][1], $pairs[$j][1]] = [$pairs[$j][1], $pairs[$i][1]];
                        $changed = true;
                        break;
                    }
                }
            }
            if (! $changed) {
                break;
            }
        }

        return $pairs;
    }
}
