<?php

namespace App\Services\Tournament;

use App\Enums\CategoryFormat;
use App\Models\TournamentCategory;

/**
 * «Vista previa en palabras» del formato de una categoría: explica, para alguien que no conoce las reglas,
 * cómo se jugará con N parejas (o jugadores). Usa las mismas reglas que el sorteo (DrawService, BracketBuilder),
 * así lo que se promete es lo que después se arma.
 */
class FormatPreviewService
{
    /**
     * @return array{summary: string, lines: list<string>, teams: int, unit: string}
     */
    public function describe(TournamentCategory $c, ?int $teams = null): array
    {
        $n = max(0, $teams ?? (int) ($c->capacity ?: ($c->isIndividual() ? 16 : 12)));
        $individual = $c->isIndividual();
        $unit = $individual ? 'jugadores' : 'parejas';
        $lines = match ($c->format) {
            CategoryFormat::GroupsKnockout => $this->groups($c, $n),
            CategoryFormat::Knockout => $this->knockout($c, $n),
            CategoryFormat::RoundRobin, CategoryFormat::FixedAmericano => $this->roundRobin($c, $n),
            CategoryFormat::Americano => $this->americano($c, $n),
            CategoryFormat::Mexicano => $this->mexicano($c, $n),
            default => [],
        };
        if ($this->tooFew($c, $n)) {
            $lines = [$individual
                ? 'Se necesitan al menos 4 jugadores para armar los partidos.'
                : 'Se necesitan al menos 2 parejas para armar los partidos.'];
        } else {
            $lines[] = $this->matchFormat($c);
            if ($tb = $this->tiebreakers($c)) {
                $lines[] = $tb;
            }
        }

        return ['summary' => $this->summary($c), 'lines' => array_values(array_filter($lines)), 'teams' => $n, 'unit' => $unit];
    }

    /** Una línea para la tarjeta de la categoría: «Grupos de 3 y luego llave · al mejor de 3 sets». */
    public function summary(TournamentCategory $c): string
    {
        $how = match ($c->format) {
            CategoryFormat::GroupsKnockout => "Grupos de {$this->groupSize($c)}, pasan {$this->qualifiers($c)} por grupo a una llave",
            CategoryFormat::Knockout => 'Eliminación directa: quien pierde queda fuera',
            CategoryFormat::RoundRobin => 'Todos contra todos: gana quien suma más',
            CategoryFormat::FixedAmericano => 'Americano con tu pareja: todos contra todos',
            CategoryFormat::Americano => 'Americano individual: cambias de pareja cada ronda',
            CategoryFormat::Mexicano => 'Mexicano individual: rondas parejas según la tabla',
            default => $c->format?->getLabel() ?? '',
        };

        return $how.' · '.$this->shortMatchFormat($c);
    }

    // ── Formatos ──────────────────────────────────────────────────────

    protected function groups(TournamentCategory $c, int $n): array
    {
        if ($n < 2) {
            return [];
        }
        $sizes = DrawService::groupSizes($n, $this->groupSize($c));
        $count = count($sizes);
        $q = $this->qualifiers($c);
        $lines = ["Con {$n} parejas se ".($count === 1 ? 'arma 1 grupo' : "arman {$count} grupos").' '.$this->sizesText($sizes).'.'];
        $played = array_unique(array_map(fn ($s) => $s - 1, $sizes));
        sort($played);
        $lines[] = 'En su grupo cada pareja juega contra todas las demás: '.$this->orList($played).' '.(max($played) === 1 ? 'partido' : 'partidos').' asegurados.';

        $qualified = array_sum(array_map(fn ($s) => min($q, $s), $sizes));
        if ($qualified < 2) {
            $lines[] = 'Gana el grupo quien termine primero.';

            return $lines;
        }
        $size = BracketBuilder::sizeFor($qualified);
        $rounds = (int) log($size, 2);
        $byes = $size - $qualified;
        $first = mb_strtolower(DrawService::roundName($rounds - 1));
        $pass = $q === 1 ? 'Pasa la mejor' : "Pasan las {$q} mejores";
        if ($byes === 0) {
            $lines[] = "{$pass} de cada grupo ({$qualified} parejas) a ".($rounds === 1 ? 'la final' : $first).'.';
        } else {
            $second = mb_strtolower(DrawService::roundName($rounds - 2));
            $lines[] = "{$pass} de cada grupo ({$qualified} parejas). Como no es una llave exacta, las {$byes} mejores pasan directo a {$second}"
                .' y las otras '.($qualified - $byes).' juegan una ronda previa.';
        }
        $lines[] = 'Desde ahí es eliminación directa: quien pierde queda fuera, hasta la final.';
        if ($c->has_consolation) {
            $lines[] = 'Quienes pierdan su primer partido de la llave siguen jugando en un cuadro de consolación.';
        }

        return $lines;
    }

    protected function knockout(TournamentCategory $c, int $n): array
    {
        if ($n < 2) {
            return [];
        }
        $size = BracketBuilder::sizeFor($n);
        $rounds = (int) log($size, 2);
        $byes = $size - $n;
        $first = mb_strtolower(DrawService::roundName($rounds - 1));
        $lines = ["Con {$n} parejas se arma una llave que parte en ".($rounds === 1 ? 'la final' : $first).'.'];
        if ($byes > 0) {
            $second = mb_strtolower(DrawService::roundName($rounds - 2));
            $lines[] = "Las {$byes} mejores cabezas de serie pasan directo a {$second}; el resto juega la primera ronda.";
        }
        $lines[] = 'Quien pierde queda fuera. Para salir campeón hay que ganar '.$rounds.' '.($rounds === 1 ? 'partido' : 'partidos').($byes > 0 ? ' (uno menos si pasas directo)' : '').'.';
        if ($c->has_consolation) {
            $lines[] = 'Quienes pierdan su primer partido siguen jugando en un cuadro de consolación.';
        }

        return $lines;
    }

    protected function roundRobin(TournamentCategory $c, int $n): array
    {
        if ($n < 2) {
            return [];
        }
        $each = $n - 1;
        $total = intdiv($n * ($n - 1), 2);
        $lines = ["Las {$n} parejas juegan todas contra todas: {$each} ".($each === 1 ? 'partido' : 'partidos')." cada una ({$total} en total)."];
        $lines[] = $c->format === CategoryFormat::FixedAmericano
            ? 'Juegas siempre con tu pareja y, en cada ronda, cambian de cancha para que nadie juegue siempre en la misma.'
            : 'No hay llave: gana quien termine primero en la tabla.';
        if ($c->format === CategoryFormat::FixedAmericano) {
            $lines[] = 'Gana la pareja que termine primera en la tabla.';
        }

        return $lines;
    }

    protected function americano(TournamentCategory $c, int $n): array
    {
        if ($n < 4) {
            return [];
        }
        $rounds = $c->rounds ?: min($n - 1, 7);
        $courts = intdiv($n, 4);
        $rest = $n - $courts * 4;
        $lines = ["Con {$n} jugadores se juegan {$rounds} ".($rounds === 1 ? 'ronda' : 'rondas')." en {$courts} ".($courts === 1 ? 'cancha' : 'canchas').'.'];
        $lines[] = 'Te inscribes solo: en cada ronda juegas con una pareja distinta y contra rivales distintos.';
        if ($rest > 0) {
            $lines[] = "En cada ronda descansan {$rest} ".($rest === 1 ? 'jugador' : 'jugadores').'; el descanso va rotando para que sea parejo.';
        }
        $lines[] = 'Cada punto que ganas suma para ti. Gana quien termine con más en la tabla individual.';

        return $lines;
    }

    protected function mexicano(TournamentCategory $c, int $n): array
    {
        if ($n < 4) {
            return [];
        }
        $courts = intdiv($n, 4);
        $lines = ["Con {$n} jugadores se juega en {$courts} ".($courts === 1 ? 'cancha' : 'canchas').' por ronda'.($c->rounds ? ", {$c->rounds} rondas en total." : '.')];
        $lines[] = 'Te inscribes solo. La primera ronda se arma por ranking; desde la segunda, según la tabla: en cada cancha el 1º y el 4º juegan contra el 2º y el 3º.';
        $lines[] = 'Así los partidos son cada vez más parejos. Gana quien sume más en la tabla individual.';

        return $lines;
    }

    // ── Detalles ──────────────────────────────────────────────────────

    protected function matchFormat(TournamentCategory $c): string
    {
        if ($c->isPointsBased()) {
            if ($c->matchFormat('mode') === 'time') {
                $min = (int) $c->matchFormat('minutes');

                return "Cada partido dura {$min} minutos: al sonar el tiempo se anota el marcador (puede terminar empatado) y se rota.";
            }

            return 'Cada partido se juega a '.(int) $c->matchFormat('americano_points').' puntos en total (se cuentan los puntos de cada pareja).';
        }
        $games = (int) $c->matchFormat('games_per_set');
        $text = (int) $c->matchFormat('sets') === 1
            ? "Los partidos son a un set de {$games} games"
            : "Los partidos son al mejor de 3 sets de {$games} games";
        $extras = [];
        if ($c->matchFormat('golden_point')) {
            $extras[] = 'punto de oro en 40-40';
        }
        if ((int) $c->matchFormat('sets') === 3 && $c->matchFormat('super_tiebreak')) {
            $extras[] = 'si van 1-1, el tercer set es un súper tie-break a '.(int) $c->matchFormat('tiebreak_points').' puntos';
        }

        return $text.($extras ? ', con '.implode('; ', $extras) : '').'.';
    }

    protected function shortMatchFormat(TournamentCategory $c): string
    {
        if ($c->isPointsBased()) {
            return $c->matchFormat('mode') === 'time'
                ? 'rondas de '.(int) $c->matchFormat('minutes').' min'
                : 'a '.(int) $c->matchFormat('americano_points').' puntos';
        }

        return (int) $c->matchFormat('sets') === 1 ? 'a un set' : 'al mejor de 3 sets';
    }

    protected function tiebreakers(TournamentCategory $c): ?string
    {
        $hasTable = $c->format !== CategoryFormat::Knockout;
        if (! $hasTable) {
            return null;
        }
        $labels = TournamentCategory::tiebreakerLabels($c->isPointsBased());
        $order = $c->tiebreakerOrder();
        if ($c->isIndividual()) {
            $order = array_values(array_diff($order, ['head_to_head']));
        }
        $names = array_map(fn ($k) => mb_strtolower($labels[$k] ?? $k), $order);
        if (! $names) {
            return null;
        }

        return 'En la tabla se ordena por '.array_shift($names).($names ? '; si hay empate, por '.implode(', luego ', $names) : '').'.';
    }

    protected function tooFew(TournamentCategory $c, int $n): bool
    {
        return $c->isIndividual() ? $n < 4 : $n < 2;
    }

    protected function groupSize(TournamentCategory $c): int
    {
        return max(3, (int) ($c->group_size ?: TournamentCategory::DEFAULT_GROUP_SIZE));
    }

    protected function qualifiers(TournamentCategory $c): int
    {
        return max(1, (int) ($c->qualifiers_per_group ?: 2));
    }

    /** «de 3» / «: 2 de 4 y 1 de 3». */
    protected function sizesText(array $sizes): string
    {
        $counts = array_count_values($sizes);
        krsort($counts);
        if (count($counts) === 1) {
            return 'de '.array_key_first($counts);
        }
        $parts = [];
        foreach ($counts as $size => $k) {
            $parts[] = ($k === 1 ? 'uno' : $k).' de '.$size;
        }

        return '('.implode(' y ', $parts).')';
    }

    protected function orList(array $items): string
    {
        $items = array_map('strval', $items);
        $last = array_pop($items);

        return $items ? implode(', ', $items).' o '.$last : (string) $last;
    }
}
