<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Categorías de jugadores y perfiles públicos:
 * - foto del jugador,
 * - niveles en que el club desbloqueó a un jugador pese a sus títulos,
 * - lugar del torneo (dirección o club donde se juega).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('photo_path')->nullable();
        });
        Schema::table('club_user', function (Blueprint $table) {
            $table->json('unlocked_levels')->nullable();
        });
        Schema::table('tournaments', function (Blueprint $table) {
            $table->string('venue', 255)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tournaments', fn (Blueprint $table) => $table->dropColumn('venue'));
        Schema::table('club_user', fn (Blueprint $table) => $table->dropColumn('unlocked_levels'));
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('photo_path'));
    }
};
