<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * «Eliminar jugador» desde el panel del club (p. ej. un nombre anotado por error o un registro sin datos).
 * - Sus reservas y pagos se conservan: quedan a su nombre como invitado (sin enlace a la ficha).
 * - Si la persona no usa su propia cuenta y no está en otros clubes, se borra por completo; si no, sólo deja este club.
 * - No se elimina a quien es parte del personal, jugó torneos o tiene sanciones en el club.
 */
class MemberRemovalService
{
    /** Por qué no se puede eliminar, o null si se puede. */
    public function blockReason(Club $club, User $user, ?User $actor = null): ?string
    {
        $m = $user->membershipIn($club);

        return match (true) {
            ! $m => 'No es jugador de este club.',
            $actor && $actor->id === $user->id => 'No puedes eliminarte a ti mismo.',
            (bool) $user->is_superadmin,
            (bool) array_diff($m->roles ?? [], ProfileService::NON_STAFF_ROLES) => "{$user->name} es parte del personal del club: primero quítale el perfil.",
            DB::table('tournament_registrations')->where('club_id', $club->id)
                ->where(fn ($q) => $q->where('player1_id', $user->id)->orWhere('player2_id', $user->id))->exists(),
            DB::table('ranking_points')->where('club_id', $club->id)->where('user_id', $user->id)->exists() => "{$user->name} jugó torneos del club (inscripciones y ranking): no se puede eliminar.",
            DB::table('sanctions')->where('club_id', $club->id)->where('user_id', $user->id)->exists() => "{$user->name} tiene sanciones registradas: no se puede eliminar.",
            DB::table('class_groups')->where('club_id', $club->id)->where('coach_id', $user->id)->exists() => "{$user->name} tiene clases como profesor: no se puede eliminar.",
            default => null,
        };
    }

    /** @return bool true si se borró la persona por completo; false si sólo dejó el club (tiene su propia cuenta). */
    public function remove(Club $club, User $user, ?User $actor = null): bool
    {
        if ($reason = $this->blockReason($club, $user, $actor)) {
            throw new BusinessRuleException($reason);
        }
        $name = $user->name;
        $deleted = false;

        DB::transaction(function () use ($club, $user, &$deleted) {
            // Reservas y jugadores de la reserva: quedan a su nombre como invitado.
            DB::table('reservations')->where('club_id', $club->id)->where('user_id', $user->id)->update([
                'guest_name' => DB::raw('COALESCE(guest_name, '.DB::getPdo()->quote($user->name).')'),
                'guest_phone' => DB::raw('COALESCE(guest_phone, '.DB::getPdo()->quote((string) $user->phone).')'),
                'user_id' => null,
            ]);
            DB::table('reservation_participants')->where('user_id', $user->id)
                ->whereIn('reservation_id', DB::table('reservations')->where('club_id', $club->id)->select('id'))
                ->update(['name' => $user->name, 'phone' => $user->phone, 'user_id' => null]);
            foreach (['payments', 'sales'] as $table) {
                DB::table($table)->where('club_id', $club->id)->where('user_id', $user->id)->update(['user_id' => null]);
            }
            ClubMembership::where('club_id', $club->id)->where('user_id', $user->id)->delete();

            // Nadie más lo usa y no maneja su propia cuenta: se borra por completo.
            if (! $user->managesOwnAccount() && ! $user->is_superadmin && ! ClubMembership::where('user_id', $user->id)->exists()) {
                DB::table('sessions')->where('user_id', $user->id)->delete();
                $user->delete();
                $deleted = true;
            }
        });
        $user->forgetMembershipCache();
        AuditLog::record('member.removed', null, "{$name} eliminado de los jugadores del club".($deleted ? '' : ' (conserva su cuenta de Padelea)'),
            ['user_id' => $user->id, 'by' => $actor?->id]);

        return $deleted;
    }
}
