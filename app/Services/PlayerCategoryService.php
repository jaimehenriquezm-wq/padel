<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\User;
use App\Notifications\CategoryChangedNotification;
use App\Support\PlayerCategory;

/** Cambios de la categoría del jugador en un club: declaración, cambio por el personal, ascenso y desbloqueo. */
class PlayerCategoryService
{
    /** El personal cambia la categoría: queda en la auditoría y se avisa al jugador por correo. */
    public function change(ClubMembership $membership, ?string $category, string $why = ''): bool
    {
        $category = filled($category) ? trim($category) : null;
        $before = $membership->category;
        if ($before === $category) {
            return false;
        }
        $membership->update(['category' => $category]);
        $user = $membership->user;
        AuditLog::record('member.category', $membership, "{$user->name}: categoría de «".($before ?: '—').'» a «'.($category ?: '—').'»'.($why ? " ({$why})" : ''),
            ['category' => [$before, $category]]);
        if ($user->email) {
            rescue(fn () => $user->notify(new CategoryChangedNotification($membership->club, $category)), report: true);
        }
        $user->forgetMembershipCache();

        return true;
    }

    /** El jugador declara su categoría (al registrarse o en su primera inscripción): sólo si aún no tiene. */
    public function declare(Club $club, User $user, ?string $category): void
    {
        if (! filled($category) || ! in_array($category, PlayerCategory::options($club), true)) {
            return;
        }
        $membership = $user->membershipIn($club);
        if (! $membership || filled($membership->category)) {
            return;
        }
        $membership->update(['category' => $category]);
        AuditLog::record('member.category', $membership, "{$user->name} declaró ser de {$category}");
        $user->forgetMembershipCache();
    }

    /** Sube al jugador a la categoría anterior a un nivel en que está bloqueado (p. ej. de 4ª a 3ª). */
    public function promote(ClubMembership $membership, int $level): string
    {
        $club = $membership->club;
        if (! PlayerCategory::exists($level, $club) || PlayerCategory::isTop($level)) {
            throw new BusinessRuleException('No hay una categoría superior a '.PlayerCategory::label($level, $club).'.');
        }
        $target = PlayerCategory::label($level - 1, $club);
        $this->change($membership, $target, 'ascenso por títulos en '.PlayerCategory::label($level, $club));

        return $target;
    }

    /** Permite que el jugador siga jugando un nivel aunque ya haya ganado los títulos que lo bloquean. */
    public function unlock(ClubMembership $membership, int $level): void
    {
        $levels = array_map('intval', $membership->unlocked_levels ?? []);
        if (in_array($level, $levels, true)) {
            return;
        }
        $levels[] = $level;
        sort($levels);
        $membership->update(['unlocked_levels' => $levels]);
        AuditLog::record('member.unlocked', $membership, "{$membership->user->name} desbloqueado para seguir jugando ".PlayerCategory::label($level, $membership->club));
        $membership->user->forgetMembershipCache();
    }
}
