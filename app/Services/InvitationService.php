<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Club;
use App\Models\User;
use App\Notifications\InvitationNotification;
use Illuminate\Support\Facades\Password;

/** Invita a un usuario creado por el personal a crear su clave y usar el portal del club. */
class InvitationService
{
    public const BROKER = 'invitations';

    public function invite(Club $club, User $user): void
    {
        if (! $user->email) {
            throw new BusinessRuleException("{$user->name} no tiene correo registrado; agrégalo para enviarle la invitación.");
        }
        $token = Password::broker(self::BROKER)->createToken($user);
        $user->notify(new InvitationNotification($club, $token));
        $user->membershipIn($club)?->forceFill(['invited_at' => now()])->save();
    }
}
