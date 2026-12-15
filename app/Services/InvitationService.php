<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\User;
use App\Notifications\InvitationNotification;
use Illuminate\Support\Facades\Password;

/** Invita a un usuario creado por el personal a crear su clave y usar el portal del club. */
class InvitationService
{
    public const BROKER = 'invitations';

    /** Solo se invita a quien aún no usa su cuenta: la invitación le permite fijar la clave. */
    public function canInvite(User $user): bool
    {
        return (bool) $user->email && ! $user->managesOwnAccount() && ! $user->is_superadmin;
    }

    public function invite(Club $club, User $user): void
    {
        if (! $user->email) {
            throw new BusinessRuleException("{$user->name} no tiene correo registrado; agrégalo para enviarle la invitación.");
        }
        if (! $this->canInvite($user)) {
            throw new BusinessRuleException("{$user->name} ya usa su cuenta de Padelea. Si olvidó su clave, puede recuperarla con «¿Olvidaste tu clave?» al ingresar.");
        }
        $token = Password::broker(self::BROKER)->createToken($user);
        $user->notify(new InvitationNotification($club, $token));
        $membership = $user->membershipIn($club);
        $membership?->forceFill(['invited_at' => now()])->save();
        AuditLog::record('member.invited', $membership, "Invitación enviada a {$user->name} ({$user->email})");
    }
}
