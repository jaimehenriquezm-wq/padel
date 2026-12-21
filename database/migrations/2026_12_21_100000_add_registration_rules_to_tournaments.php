<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reglas de la inscripción en línea.
 * Cuenta propia: los dos jugadores deben estar registrados en la plataforma (no se inscribe a alguien sólo con su correo).
 * Límites a las restricciones horarias que indican los jugadores:
 * - modo: «simple» (sólo no puedo AM / no puedo PM, una por día) o «flexible» (franjas y rangos exactos),
 * - momento desde el que ya no se aceptan (p. ej. sábado a mediodía, por las instancias finales).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->boolean('require_accounts')->default(true);
            $table->string('unavailability_mode', 20)->default('simple');
            $table->dateTime('unavailability_until')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn(['require_accounts', 'unavailability_mode', 'unavailability_until']);
        });
    }
};
