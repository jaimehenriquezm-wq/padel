<?php

namespace App\Services\Tournament;

/**
 * Genera las rondas de un americano: en cada ronda los jugadores forman parejas distintas
 * y enfrentan rivales distintos, repitiendo lo menos posible. Si sobran jugadores, descansan
 * por turnos (siempre descansa quien menos ha descansado).
 *
 * Es puro: recibe ids y devuelve la estructura, sin tocar la base de datos.
 */
class AmericanoScheduler
{
    protected array $partners = [];

    protected array $opponents = [];

    protected array $rests = [];

    /**
     * @param  array<int>  $players
     * @return array<int, array{matches: array<int, array{0: array{int,int}, 1: array{int,int}}>, resting: array<int>}>
     */
    public function generate(array $players, int $rounds, ?int $courts = null, ?int $seed = null): array
    {
        $players = array_values(array_unique($players));
        if (count($players) < 4) {
            throw new \InvalidArgumentException('Un americano necesita al menos 4 jugadores.');
        }
        if ($seed !== null) {
            mt_srand($seed);
        }
        $this->partners = $this->opponents = [];
        $this->rests = array_fill_keys($players, 0);

        $maxMatches = intdiv(count($players), 4);
        if ($courts) {
            $maxMatches = min($maxMatches, $courts);
        }

        $out = [];
        for ($r = 0; $r < $rounds; $r++) {
            [$playing, $resting] = $this->pickPlaying($players, $maxMatches * 4);
            $matches = $this->bestRound($playing);
            foreach ($matches as [$a, $b]) {
                $this->bump($this->partners, $a[0], $a[1]);
                $this->bump($this->partners, $b[0], $b[1]);
                foreach ($a as $x) {
                    foreach ($b as $y) {
                        $this->bump($this->opponents, $x, $y);
                    }
                }
            }
            foreach ($resting as $p) {
                $this->rests[$p]++;
            }
            $out[] = ['matches' => $matches, 'resting' => $resting];
        }

        return $out;
    }

    /** Elige quién juega: descansan los que menos han descansado (al azar entre empatados). */
    protected function pickPlaying(array $players, int $slots): array
    {
        $shuffled = $players;
        shuffle($shuffled);
        usort($shuffled, fn ($a, $b) => $this->rests[$b] <=> $this->rests[$a]); // más descansos → juegan primero
        $playing = array_slice($shuffled, 0, $slots);
        $resting = array_slice($shuffled, $slots);

        return [$playing, $resting];
    }

    /** Prueba muchas combinaciones al azar y se queda con la de menor costo de repeticiones. */
    protected function bestRound(array $playing): array
    {
        $best = null;
        $bestCost = PHP_INT_MAX;
        $attempts = min(600, 60 * max(1, count($playing) / 4));

        for ($i = 0; $i < $attempts; $i++) {
            $order = $playing;
            shuffle($order);
            $matches = [];
            $cost = 0;
            foreach (array_chunk($order, 4) as [$p1, $p2, $p3, $p4]) {
                [$pair, $c] = $this->bestSplit($p1, $p2, $p3, $p4);
                $matches[] = $pair;
                $cost += $c;
            }
            if ($cost < $bestCost) {
                $best = $matches;
                $bestCost = $cost;
                if ($cost === 0) {
                    break;
                }
            }
        }

        return $best;
    }

    /** De 4 jugadores hay 3 formas de armar 2 parejas; elige la que menos repite. */
    protected function bestSplit(int $a, int $b, int $c, int $d): array
    {
        $options = [[[$a, $b], [$c, $d]], [[$a, $c], [$b, $d]], [[$a, $d], [$b, $c]]];
        $best = null;
        $bestCost = PHP_INT_MAX;
        foreach ($options as [$t1, $t2]) {
            $cost = 10 * ($this->get($this->partners, $t1[0], $t1[1]) + $this->get($this->partners, $t2[0], $t2[1]));
            foreach ($t1 as $x) {
                foreach ($t2 as $y) {
                    $cost += 3 * $this->get($this->opponents, $x, $y);
                }
            }
            if ($cost < $bestCost) {
                $best = [$t1, $t2];
                $bestCost = $cost;
            }
        }

        return [$best, $bestCost];
    }

    protected function key(int $a, int $b): string
    {
        return $a < $b ? "$a-$b" : "$b-$a";
    }

    protected function bump(array &$map, int $a, int $b): void
    {
        $k = $this->key($a, $b);
        $map[$k] = ($map[$k] ?? 0) + 1;
    }

    protected function get(array $map, int $a, int $b): int
    {
        return $map[$this->key($a, $b)] ?? 0;
    }

    /** Cuántas veces se repite cada pareja (para mostrar la calidad del sorteo). */
    public function partnerRepeats(): int
    {
        return array_sum(array_map(fn ($n) => max(0, $n - 1), $this->partners));
    }
}
