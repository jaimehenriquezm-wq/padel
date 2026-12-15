<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** El perfil base Recepción ve los torneos: cobra las inscripciones desde la ficha del torneo. */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('club_profiles')->where('key', 'recepcion')->get() as $profile) {
            $perms = json_decode($profile->permissions ?? '[]', true) ?: [];
            if (! in_array('tournaments.view', $perms, true)) {
                $perms[] = 'tournaments.view';
                DB::table('club_profiles')->where('id', $profile->id)->update(['permissions' => json_encode(array_values($perms))]);
            }
        }
    }

    public function down(): void {}
};
