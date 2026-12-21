<?php

namespace App\Services\Tournament;

use App\Enums\CategoryGender;
use App\Exceptions\BusinessRuleException;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\RankingPoint;
use App\Models\TournamentCategory;
use App\Models\User;
use App\Support\PlayerCategory;

/**
 * Quién puede jugar cada categoría de torneo según la categoría de los jugadores.
 *
 * - Cada jugador vale la posición de su categoría en la escala del club (1ª = 1, «Damas A» = 101: la mejor de su escala). Sin categoría vale lo mismo que la categoría del torneo.
 * - Quien ganó `titles_to_promote` torneos de un nivel queda «bloqueado» en ese nivel: ahí vale un número menos.
 * - Damas en categorías de varones: valen su equivalencia (ajuste «women_top_equals»: Damas A = 4ª, Damas B = 5ª…).
 *   Un varón nunca juega una categoría de damas.
 * - Pareja: modo «average» (el promedio debe ser ≥ nivel), «each» (cada uno ≥ nivel) u «off» (sin restricción).
 * - Mixtos: las categorías de hombres y de mujeres que el club marcó (mixed_levels), sin importar el modo.
 * - Individual (americano rotativo, mexicano): el número del jugador ≥ nivel.
 */
class EligibilityService
{
    public const MODES = ['average', 'each', 'off'];

    /** @var array<string, array> */
    protected array $cache = [];

    /** Mensaje de por qué la pareja (o el jugador) no puede jugar la categoría; null si puede. */
    public function check(TournamentCategory $category, User $player1, ?User $player2 = null): ?string
    {
        // Rama de la categoría: se informa antes que el nivel (p. ej. un jugador en una categoría femenina).
        foreach (array_filter([$player1, $player2]) as $p) {
            if (! $this->fitsGender($category, $p)) {
                return "{$p->name} no cumple la rama de la categoría ({$category->gender->getLabel()}).";
            }
        }
        if ($message = $this->checkMixed($category, $player1, $player2)) {
            return $message;
        }
        $club = $category->club;
        $level = PlayerCategory::number($category->level, $club);
        $mode = $this->mode($club);
        if ($level === null || $mode === 'off') {
            return null;
        }
        $a = $this->rating($club, $player1, $level);

        if ($category->isIndividual()) {
            return $a['value'] >= $level ? null : $this->tooGood($club, $a, $level, null);
        }

        if ($mode === 'each') {
            foreach (array_filter([$a, $player2 ? $this->rating($club, $player2, $level) : null]) as $r) {
                if ($r['value'] < $level) {
                    return $this->tooGood($club, $r, $level, null, true);
                }
            }

            return null;
        }

        // Promedio: con pareja se exige v1 + v2 ≥ 2·nivel; solo (busca pareja) basta con que exista una pareja posible.
        if (! $player2) {
            return 2 * $level <= $a['value'] + PlayerCategory::lowest($level, $club) ? null : $this->tooGood($club, $a, $level, 2 * $level - $a['value']);
        }
        $b = $this->rating($club, $player2, $level);
        if (2 * $level <= $a['value'] + $b['value']) {
            return null;
        }
        $better = $b['value'] < $a['value'] ? $b : $a;

        return $this->tooGood($club, $better, $level, 2 * $level - $better['value']);
    }

    /** Mixto con categorías elegidas: cada uno debe ser de una permitida y la pareja, un hombre y una mujer. */
    protected function checkMixed(TournamentCategory $category, User $player1, ?User $player2): ?string
    {
        $allowed = $category->mixed_levels;
        if ($category->gender !== CategoryGender::Mixed || (empty($allowed['men']) && empty($allowed['women']))) {
            return null;
        }
        $club = $category->club;
        $sides = [];
        foreach (array_filter([$player1, $player2]) as $p) {
            $own = $this->categoryOf($club, $p);
            $number = PlayerCategory::number($own, $club);
            $scale = $number === null ? 'any' : PlayerCategory::genderOf($number, $club);
            $side = in_array($p->gender, ['male', 'female'], true) ? $p->gender : $scale;
            $sides[] = $side;
            if ($number === null) {
                continue; // «No sé»: el club la revisa, igual que en las demás categorías.
            }
            $lists = match ($side) {
                'male' => [$allowed['men'] ?? []],
                'female' => [$allowed['women'] ?? []],
                default => [$allowed['men'] ?? [], $allowed['women'] ?? []],
            };
            if (in_array([], $lists, true)) {
                continue; // de ese lado pueden todas
            }
            $levels = array_merge(...$lists);
            if (! in_array($number, array_map(fn ($l) => PlayerCategory::number($l, $club), $levels), true)) {
                $who = match ($side) {
                    'male' => 'los hombres deben ser de ',
                    'female' => 'las mujeres deben ser de ',
                    default => 'deben ser de ',
                };

                return "{$p->name} es de {$own}: en {$category->name} {$who}".implode(', ', array_unique($levels)).'.';
            }
        }
        if (count($sides) === 2 && $sides[0] === $sides[1] && $sides[0] !== 'any') {
            return "{$category->name} es mixto: la pareja debe ser un hombre y una mujer.";
        }

        return null;
    }

    /**
     * Rama: en damas no entran varones (por su ficha o porque su categoría es de varones); en varones sí entran
     * damas cuya categoría tenga equivalencia, y ahí decide el nivel.
     */
    public function fitsGender(TournamentCategory $category, User $player): bool
    {
        if (! in_array($category->gender, [CategoryGender::Male, CategoryGender::Female], true)) {
            return true;
        }
        $club = $category->club;
        $number = PlayerCategory::number($this->categoryOf($club, $player), $club);
        $scale = $number === null ? 'any' : PlayerCategory::genderOf($number, $club);
        if ($category->gender === CategoryGender::Female) {
            return $player->gender === 'female' || ($player->gender !== 'male' && $scale !== 'male');
        }

        return $player->gender !== 'female' || ($scale === 'female' && (int) $club->setting('women_top_equals') > 0);
    }

    public function assertEligible(TournamentCategory $category, User $player1, ?User $player2 = null): void
    {
        if ($message = $this->check($category, $player1, $player2)) {
            throw new BusinessRuleException($message);
        }
    }

    public function mode(Club $club): string
    {
        $mode = (string) $club->setting('category_eligibility');

        return in_array($mode, self::MODES, true) ? $mode : 'average';
    }

    /**
     * Valor del jugador en un nivel.
     *
     * @return array{name: string, category: ?string, number: ?int, value: int, locked: bool, titles: int, equals: ?string}
     */
    public function rating(Club $club, User $user, int $level): array
    {
        $category = $this->categoryOf($club, $user);
        $number = PlayerCategory::number($category, $club);
        // Una categoría de otra escala (p. ej. «Damas B» frente a «4ª») no se compara: vale como sin categoría.
        if ($number !== null && ! PlayerCategory::sameScale($number, $level)) {
            $number = $equals = PlayerCategory::womenAsMen($number, $level, $club);
        }
        $titles = $this->titles($club, $user->id, $level);
        $locked = $this->lockedBy($club, $user, $level, $titles);
        $value = $number ?? $level;
        if ($locked) {
            $value = min($value, $level - 1);
        }

        return ['name' => $user->name, 'category' => $category, 'number' => $number, 'value' => $value, 'locked' => $locked, 'titles' => $titles,
            'equals' => isset($equals) ? PlayerCategory::label($equals, $club) : null];
    }

    /** Categoría del jugador en el club (o, en un club externo, la que tiene en el club organizador). */
    public function categoryOf(Club $club, User $user): ?string
    {
        foreach ($this->memberships($club, $user->id) as $m) {
            if (filled($m->category)) {
                return $m->category;
            }
        }

        return null;
    }

    /** Torneos ganados (campeón) en un nivel, en el club y en su club organizador, vigentes o no. */
    public function titles(Club $club, int $userId, int $level): int
    {
        return $this->titlesByLevel($club, $userId)[$level] ?? 0;
    }

    /** @return array<int, int> nivel => títulos */
    public function titlesByLevel(Club $club, int $userId): array
    {
        $key = $club->id.':'.$userId;
        if (! isset($this->cache[$key])) {
            $rows = RankingPoint::withoutGlobalScopes()->whereIn('club_id', $this->clubIds($club))->where('user_id', $userId)
                ->where('stage_reached', 'champion')->get(['id', 'tournament_category_id', 'level']);
            $out = [];
            foreach ($rows->unique(fn ($r) => $r->tournament_category_id ?? 'manual-'.$r->id) as $r) {
                if ($n = PlayerCategory::number($r->level, $club)) {
                    $out[$n] = ($out[$n] ?? 0) + 1;
                }
            }
            ksort($out);
            $this->cache[$key] = $out;
        }

        return $this->cache[$key];
    }

    /**
     * Niveles en que el jugador está bloqueado por títulos (para la ficha del socio y las sugerencias de ascenso).
     *
     * @return array<int, array{level: int, label: string, titles: int, promote_to: ?string}>
     */
    public function locks(Club $club, User $user): array
    {
        $out = [];
        foreach ($this->titlesByLevel($club, $user->id) as $level => $titles) {
            if ($this->lockedBy($club, $user, $level, $titles)) {
                $out[] = ['level' => $level, 'label' => PlayerCategory::label($level, $club), 'titles' => $titles,
                    'promote_to' => PlayerCategory::isTop($level) ? null : PlayerCategory::label($level - 1, $club)];
            }
        }

        return $out;
    }

    /** Olvida lo calculado (tras asignar puntos o cambiar una ficha). */
    public function forget(): void
    {
        $this->cache = [];
    }

    protected function lockedBy(Club $club, User $user, int $level, int $titles): bool
    {
        $threshold = (int) $club->setting('titles_to_promote');
        if ($threshold <= 0 || $titles < $threshold) {
            return false;
        }
        foreach ($this->memberships($club, $user->id) as $m) {
            if (in_array($level, array_map('intval', $m->unlocked_levels ?? []), true)) {
                return false;
            }
        }

        return true;
    }

    /** Fichas del jugador: primero la del club, luego la del club organizador. */
    protected function memberships(Club $club, int $userId)
    {
        return ClubMembership::whereIn('club_id', $this->clubIds($club))->where('user_id', $userId)->get()
            ->sortBy(fn ($m) => $m->club_id === $club->id ? 0 : 1)->values();
    }

    protected function clubIds(Club $club): array
    {
        return array_values(array_filter([$club->id, $club->organizer_club_id]));
    }

    /** Mensaje para quien es «demasiado bueno» para la categoría. */
    protected function tooGood(Club $club, array $r, int $level, ?int $partnerNeeded, bool $each = false): string
    {
        $cat = PlayerCategory::label($level, $club);
        $partner = $partnerNeeded !== null && $partnerNeeded <= PlayerCategory::lowest($level, $club)
            ? ' o jugar con una pareja de '.PlayerCategory::label($partnerNeeded, $club).' o menor' : '';

        if ($r['locked']) {
            $promote = ! PlayerCategory::isTop($level) ? 'debe subir a '.PlayerCategory::label($level - 1, $club) : 'no puede volver a jugarla';
            $titles = $r['titles'] === 1 ? '1 torneo' : "{$r['titles']} torneos";

            return "{$r['name']} ganó {$titles} de {$cat}: {$promote}{$partner}.";
        }
        $is = $r['category'] ? "{$r['name']} es de {$r['category']}".($r['equals'] ? " (equivale a {$r['equals']})" : '') : $r['name'];
        if ($each) {
            return "{$is}: no puede jugar {$cat} (cada integrante debe ser de {$cat} o menor).";
        }
        if ($partner !== '') {
            return "{$is}: para jugar {$cat} necesita una pareja de ".PlayerCategory::label($partnerNeeded, $club).' o menor.';
        }

        return "{$is}: no puede jugar {$cat}.";
    }
}
