<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Consumos por jugador: a quién de la reserva o de la inscripción del torneo se le anotó. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->foreignId('reservation_participant_id')->nullable()->after('reservation_id')->constrained()->nullOnDelete();
            $table->foreignId('tournament_registration_id')->nullable()->after('reservation_participant_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->dropConstrainedForeignId('tournament_registration_id');
            $table->dropConstrainedForeignId('reservation_participant_id');
        });
    }
};
