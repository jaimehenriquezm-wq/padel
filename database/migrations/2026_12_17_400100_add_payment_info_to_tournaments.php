<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cómo se paga la inscripción de un torneo (p. ej. «En el club antes del primer partido» o los datos de transferencia).
 * Se muestra al jugador en el último paso de la inscripción.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->text('payment_info')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tournaments', fn (Blueprint $table) => $table->dropColumn('payment_info'));
    }
};
