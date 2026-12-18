<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Interclub: equipos (clubes) que participan, si el club juega de local o de visita, y partidos cargados
 * a mano entre parejas de dos equipos, por categoría. Las parejas del club salen de la nómina; las de los
 * otros clubes van sólo con nombres.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->boolean('is_home')->nullable()->after('ranking_multiplier');
        });

        Schema::create('interclub_teams', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->boolean('is_own')->default(false);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('interclub_matches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->nullable()->constrained()->nullOnDelete();
            $table->string('label', 60)->nullable(); // «Partido 1», «Final»…
            $table->foreignId('team1_id')->constrained('interclub_teams')->cascadeOnDelete();
            $table->foreignId('team2_id')->constrained('interclub_teams')->cascadeOnDelete();
            $table->foreignId('team1_registration_id')->nullable()->constrained('tournament_registrations')->nullOnDelete();
            $table->foreignId('team2_registration_id')->nullable()->constrained('tournament_registrations')->nullOnDelete();
            $table->string('team1_names', 160)->nullable();
            $table->string('team2_names', 160)->nullable();
            $table->dateTime('scheduled_at')->nullable();
            $table->string('court', 60)->nullable();
            $table->string('score', 60)->nullable(); // games del equipo 1 primero
            $table->unsignedTinyInteger('winner')->nullable(); // 1 | 2
            $table->timestamps();
            $table->index(['tournament_id', 'tournament_category_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('interclub_matches');
        Schema::dropIfExists('interclub_teams');
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn('is_home');
        });
    }
};
