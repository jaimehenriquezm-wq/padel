<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * last_login_at: la persona ya usó su cuenta. Desde ahí la administra ella: el personal de un club
 * no le cambia el correo ni le manda invitaciones (que reemplazarían su clave).
 * Se rellena con las sesiones guardadas y con los correos ya confirmados.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('last_login_at')->nullable()->after('remember_token');
        });

        if (Schema::hasTable('sessions')) {
            foreach (DB::table('sessions')->whereNotNull('user_id')->groupBy('user_id')->selectRaw('user_id, MAX(last_activity) as last')->get() as $s) {
                DB::table('users')->where('id', $s->user_id)->update(['last_login_at' => date('Y-m-d H:i:s', (int) $s->last)]);
            }
        }
        DB::table('users')->whereNull('last_login_at')->whereNotNull('email_verified_at')->update(['last_login_at' => DB::raw('email_verified_at')]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('last_login_at');
        });
    }
};
