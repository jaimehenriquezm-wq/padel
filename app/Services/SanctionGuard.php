<?php

namespace App\Services;

use App\Enums\SanctionScope;
use App\Exceptions\BusinessRuleException;
use App\Models\Sanction;
use App\Models\User;

/** Impide reservar o inscribir a un jugador con una sanción vigente. */
class SanctionGuard
{
    /** Sanción vigente que bloquea ese ámbito, o null. */
    public function blockingFor(int $userId, int $clubId, SanctionScope $scope): ?Sanction
    {
        return Sanction::withoutGlobalScopes()
            ->where('club_id', $clubId)
            ->where('user_id', $userId)
            ->activeBlocking()
            ->whereIn('scope', [SanctionScope::All->value, $scope->value])
            ->orderByDesc('starts_at')
            ->first();
    }

    public function assertCanReserve(?User $user, int $clubId): void
    {
        $this->assert($user, $clubId, SanctionScope::Reservations, 'reservar');
    }

    public function assertCanCompete(?User $user, int $clubId): void
    {
        $this->assert($user, $clubId, SanctionScope::Tournaments, 'inscribirse en torneos');
    }

    protected function assert(?User $user, int $clubId, SanctionScope $scope, string $action): void
    {
        if (! $user) {
            return;
        }
        if ($sanction = $this->blockingFor($user->id, $clubId, $scope)) {
            throw new BusinessRuleException("{$user->name} no puede {$action}: {$sanction->summary()}.");
        }
    }
}
