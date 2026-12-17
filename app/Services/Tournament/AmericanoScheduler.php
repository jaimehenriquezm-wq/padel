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

    /** Cancha de la ronda anterior de cada jugador. */
    protected array $lastCourt = [];

    /** Peso de las canchas frente a repetir pareja (10) o rival (3). */
    public const COURT_REPEAT_COST = 1;

    /** Repetir la cancha de la ronda anterior pesa como jugar tantas veces en ella. */
    public const LAST_COURT_WEIGHT = 3;

    /** Veces que cada jugador ha jugado en cada cancha. */
    protected array $courtHistory = [];

    /** «Cancha N» del partido en la posición p de la ronda r con k canchas: rota una cancha por ronda. */
    public static function courtFor(int $round, int $position, int $courts): int
    {
        return $courts > 0 ? (($position - 1 + $round - 1) % $courts) + 1 : $position;
    }

    /**
     * Ordena los partidos de una ronda (posición 1, 2, …) para que la menor cantidad de jugadores repita
     * la cancha de la ronda anterior. Prueba todas las combinaciones si son pocas; si no, de a una.
     *
     * @param  array<int, array<int>>  $matches  jugadores de cada partido
     * @param  array<int, int>  $lastCourt  jugador → cancha de la ronda anterior
     * @param  array<int, array<int, int>>  $history  jugador → cancha → veces que jugó en ella
     * @return array{0: array<int>, 1: int} índices de $matches en orden de posición y su costo
     */
    public static function orderForCourts(array $matches, array $lastCourt, int $round, int $courts, array $history = []): array
    {
        $n = count($matches);
        // Repetir la cancha de la ronda anterior pesa más; además se reparte el uso de las canchas en el torneo.
        $cost = function (int $match, int $position) use ($matches, $lastCourt, $round, $courts, $history) {
            $court = self::courtFor($round, $position, $courts);
            $c = 0;
            foreach ($matches[$match] as $pid) {
                $c += (($lastCourt[$pid] ?? 0) === $court ? self::LAST_COURT_WEIGHT : 0) + ($history[$pid][$court] ?? 0);
            }

            return $c;
        };
        if (! $lastCourt || $courts < 2) {
            return [range(0, max(0, $n - 1)), 0];
        }
        $table = [];
        for ($m = 0; $m < $n; $m++) {
            for ($p = 1; $p <= $n; $p++) {
                $table[$m][$p] = $cost($m, $p);
            }
        }
        if ($n <= 6) {
            $best = null;
            $bestCost = PHP_INT_MAX;
            foreach (self::permutations(range(0, $n - 1)) as $perm) {
                $c = 0;
                foreach ($perm as $i => $m) {
                    $c += $table[$m][$i + 1];
                    if ($c >= $bestCost) {
                        continue 2;
                    }
                }
                $best = $perm;
                $bestCost = $c;
                if ($c === 0) {
                    break;
                }
            }

            return [$best, $bestCost];
        }
        $left = range(0, $n - 1);
        $order = [];
        $total = 0;
        for ($p = 1; $p <= $n; $p++) {
            usort($left, fn ($a, $b) => $table[$a][$p] <=> $table[$b][$p]);
            $m = array_shift($left);
            $order[] = $m;
            $total += $table[$m][$p];
        }

        return [$order, $total];
    }

    protected static function permutations(array $items): \Generator
    {
        if (count($items) <= 1) {
            yield $items;

            return;
        }
        foreach ($items as $i => $item) {
            $rest = $items;
            unset($rest[$i]);
            foreach (self::permutations(array_values($rest)) as $perm) {
                yield [$item, ...$perm];
            }
        }
    }

    /**
     * @param  array<int>  $players
     * @return array<int, array{matches: array<int, array{0: array{int,int}, 1: array{int,int}}>, resting: array<int>}> partidos en orden de posición (ver courtFor)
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
        $this->partners = $this->opponents = $this->lastCourt = $this->courtHistory = [];
        $this->rests = array_fill_keys($players, 0);

        $maxMatches = intdiv(count($players), 4);
        if ($courts) {
            $maxMatches = min($maxMatches, $courts);
        }

        $out = [];
        for ($r = 0; $r < $rounds; $r++) {
            [$playing, $resting] = $this->pickPlaying($players, $maxMatches * 4);
            $matches = $this->bestRound($playing, $r + 1, $maxMatches);
            // Posición de cada partido según la rotación de canchas.
            [$order] = self::orderForCourts(array_map(fn ($m) => array_merge(...$m), $matches), $this->lastCourt, $r + 1, $maxMatches, $this->courtHistory);
            $matches = array_map(fn ($i) => $matches[$i], $order);
            $this->lastCourt = [];
            foreach ($matches as $p => $m) {
                foreach (array_merge(...$m) as $pid) {
                    $this->lastCourt[$pid] = self::courtFor($r + 1, $p + 1, $maxMatches);
                    $this->courtHistory[$pid][$this->lastCourt[$pid]] = ($this->courtHistory[$pid][$this->lastCourt[$pid]] ?? 0) + 1;
                }
            }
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

    /** Prueba muchas combinaciones al azar y se queda con la de menor costo de repeticiones (parejas, rivales y canchas). */
    protected function bestRound(array $playing, int $round = 1, int $courts = 1): array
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
            if ($this->lastCourt && $courts > 1 && $cost < $bestCost) {
                [, $repeats] = self::orderForCourts(array_map(fn ($m) => array_merge(...$m), $matches), $this->lastCourt, $round, $courts, $this->courtHistory);
                $cost += self::COURT_REPEAT_COST * $repeats;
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
