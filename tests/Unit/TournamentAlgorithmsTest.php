<?php

namespace Tests\Unit;

use App\Services\Tournament\AmericanoScheduler;
use App\Services\Tournament\BracketBuilder;
use App\Services\Tournament\RoundRobin;
use PHPUnit\Framework\TestCase;

class TournamentAlgorithmsTest extends TestCase
{
    public function test_seed_order_places_top_seeds_apart(): void
    {
        $this->assertSame([1, 8, 4, 5, 2, 7, 3, 6], BracketBuilder::seedOrder(8));
        $this->assertSame(16, BracketBuilder::sizeFor(9));
    }

    public function test_byes_go_to_top_seeds(): void
    {
        $pairs = (new BracketBuilder)->firstRound([101, 102, 103, 104, 105, 106]); // 6 equipos → llave de 8
        $this->assertSame([101, null], $pairs[0]);
        $this->assertSame([102, null], $pairs[2]);
        $this->assertCount(4, $pairs);
    }

    public function test_avoids_same_group_in_first_round(): void
    {
        // 3 grupos → 6 clasificados: 1ºA,1ºB,1ºC,2ºA,2ºB,2ºC
        $seeded = [1, 2, 3, 4, 5, 6];
        $groupOf = [1 => 'A', 2 => 'B', 3 => 'C', 4 => 'A', 5 => 'B', 6 => 'C'];
        foreach ((new BracketBuilder)->firstRound($seeded, $groupOf) as [$a, $b]) {
            if ($a && $b) {
                $this->assertNotSame($groupOf[$a], $groupOf[$b]);
            }
        }
    }

    public function test_round_robin_everyone_plays_everyone_once(): void
    {
        $rounds = RoundRobin::rounds([1, 2, 3, 4, 5]);
        $this->assertCount(5, $rounds);
        $pairs = [];
        foreach ($rounds as $matches) {
            foreach ($matches as [$a, $b]) {
                $pairs[] = min($a, $b).'-'.max($a, $b);
            }
        }
        $this->assertCount(10, $pairs);
        $this->assertCount(10, array_unique($pairs));
    }

    public function test_americano_rotates_partners_and_rests(): void
    {
        $s = new AmericanoScheduler;
        $players = range(1, 8);
        $rounds = $s->generate($players, 7, seed: 42);
        $this->assertCount(7, $rounds);
        foreach ($rounds as $r) {
            $this->assertCount(2, $r['matches']);
            $ids = array_merge(...array_map(fn ($m) => array_merge($m[0], $m[1]), $r['matches']));
            $this->assertCount(8, array_unique($ids));
        }
        $this->assertLessThanOrEqual(2, $s->partnerRepeats());

        // 10 jugadores: descansan 2 por ronda, repartido parejo
        $rounds = $s->generate(range(1, 10), 5, seed: 7);
        $rests = array_count_values(array_merge(...array_column($rounds, 'resting')));
        $this->assertSame(10, array_sum($rests));
        $this->assertLessThanOrEqual(1, max($rests));
    }
}
