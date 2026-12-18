<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Interclub: club rival, si se juega de local o de visita, y partidos cargados a mano
 * (pareja del club contra pareja rival, que va sólo con nombres) para llevar el marcador por club.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->string('rival_club', 120)->nullable()->after('ranking_multiplier');
            $table->boolean('is_home')->nullable()->after('rival_club');
        });

        Schema::create('interclub_matches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('tournament_registration_id')->nullable()->constrained()->nullOnDelete();
            $table->string('our_names', 160)->nullable();
            $table->string('rival_names', 160);
            $table->dateTime('scheduled_at')->nullable();
            $table->string('court', 60)->nullable();
            $table->string('score', 60)->nullable();
            $table->string('winner', 10)->nullable(); // us | them
            $table->timestamps();
            $table->index(['tournament_id', 'tournament_category_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('interclub_matches');
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn(['rival_club', 'is_home']);
        });
    }
};
