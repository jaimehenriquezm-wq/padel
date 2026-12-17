<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\ClubMembership;
use App\Models\CoachProfile;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * «Eliminar mi cuenta». Nunca se borra la fila del usuario: las claves foráneas en cascada se llevarían
 * rendiciones de caja, liquidaciones, inscripciones, sanciones y ranking de los clubes.
 * - Personal de un club, o quien tiene esos registros: no se elimina solo; debe escribirnos.
 * - El resto: se anonimiza (sin nombre, correo, teléfono ni RUT; sin clave) y deja de ser parte de sus clubes.
 *   Sus reservas y consumos quedan en los clubes a nombre de «Cuenta eliminada».
 */
class AccountDeletionService
{
    public const ANONYMOUS_NAME = 'Cuenta eliminada';

    /** Por qué no se puede eliminar sola, o null si se puede. */
    public function blockReason(User $user): ?string
    {
        $reason = match (true) {
            (bool) $user->is_superadmin => 'administras la plataforma',
            ClubMembership::where('user_id', $user->id)->get()->contains(fn (ClubMembership $m) => array_diff($m->roles ?? [], ProfileService::NON_STAFF_ROLES)) => 'eres parte del personal de un club',
            DB::table('cash_handovers')->where('from_user_id', $user->id)->orWhere('to_user_id', $user->id)->exists() => 'tienes rendiciones de caja registradas',
            DB::table('coach_settlements')->where('coach_id', $user->id)->exists(),
            DB::table('class_groups')->where('coach_id', $user->id)->exists() => 'tienes clases o liquidaciones como profesor',
            DB::table('sanctions')->where('user_id', $user->id)->exists() => 'tienes sanciones registradas en un club',
            DB::table('tournament_registrations')->where('player1_id', $user->id)->orWhere('player2_id', $user->id)->exists(),
            DB::table('ranking_points')->where('user_id', $user->id)->exists() => 'participaste en torneos (inscripciones y ranking)',
            default => null,
        };

        return $reason ? "No podemos eliminar tu cuenta desde aquí porque {$reason}. Para eliminarla escríbenos a "
            .config('mail.from.address').' y lo revisamos contigo.' : null;
    }

    public function delete(User $user): void
    {
        if ($reason = $this->blockReason($user)) {
            throw new BusinessRuleException($reason);
        }

        DB::transaction(function () use ($user) {
            if ($user->email) {
                DB::table('password_reset_tokens')->where('email', $user->email)->delete();
            }
            DB::table('sessions')->where('user_id', $user->id)->delete();
            ClubMembership::where('user_id', $user->id)->delete();
            CoachProfile::withoutGlobalScopes()->where('user_id', $user->id)->delete();
            if ($user->photo_path) {
                rescue(fn () => Storage::disk('public')->delete($user->photo_path), report: false);
            }
            $user->forceFill([
                'photo_path' => null,
                'name' => self::ANONYMOUS_NAME,
                'email' => null,
                'phone' => null,
                'rut' => null,
                'birthdate' => null,
                'gender' => null,
                'password' => null,
                'email_verified_at' => null,
                'remember_token' => Str::random(60),
            ])->save();
        });
    }
}
