<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Modalidad del club: «full» (todo Padelea) o «tournaments» (solo campeonatos, para clubes que no usan Padelea en el día a día).
 * organizer_club_id: el club Padelea que dio de alta y gestiona los campeonatos de ese club externo.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clubs', function (Blueprint $table) {
            $table->string('edition', 20)->default('full')->after('status');
            $table->foreignId('organizer_club_id')->nullable()->after('edition')->constrained('clubs')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('clubs', function (Blueprint $table) {
            $table->dropConstrainedForeignId('organizer_club_id');
            $table->dropColumn('edition');
        });
    }
};
