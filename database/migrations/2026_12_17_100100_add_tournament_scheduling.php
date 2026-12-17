<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Programación de torneos:
 * - restricciones horarias por inscripción («no podemos jugar»),
 * - ajuste por torneo para permitirlas y última configuración de programación usada,
 * - canchas temporales de otros clubes, que sólo existen para un torneo.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournament_registrations', function (Blueprint $table) {
            $table->json('unavailability')->nullable();
        });
        Schema::table('tournaments', function (Blueprint $table) {
            $table->boolean('allow_unavailability')->default(true);
            $table->json('schedule_options')->nullable();
        });
        Schema::table('courts', function (Blueprint $table) {
            $table->foreignId('tournament_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('venue', 120)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('courts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('tournament_id');
            $table->dropColumn('venue');
        });
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn(['allow_unavailability', 'schedule_options']);
        });
        Schema::table('tournament_registrations', function (Blueprint $table) {
            $table->dropColumn('unavailability');
        });
    }
};
