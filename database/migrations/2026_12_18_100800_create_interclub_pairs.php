<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Interclub: parejas numeradas de cada equipo por categoría (Pareja 1, 2, 3…). Las del club salen de la nómina;
 * las de otros clubes llevan nombres opcionales. Los partidos se arman eligiendo una pareja de cada equipo,
 * y cada pareja juega una cantidad fija de partidos (por defecto 2).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->unsignedTinyInteger('matches_per_pair')->default(2)->after('is_home');
        });

        Schema::create('interclub_pairs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->constrained()->cascadeOnDelete();
            $table->foreignId('team_id')->constrained('interclub_teams')->cascadeOnDelete();
            $table->unsignedSmallInteger('number');
            $table->foreignId('tournament_registration_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('names', 160)->nullable();
            $table->timestamps();
            $table->unique(['tournament_category_id', 'team_id', 'number']);
        });

        Schema::table('interclub_matches', function (Blueprint $table) {
            $table->foreignId('pair1_id')->nullable()->after('team2_id')->constrained('interclub_pairs')->nullOnDelete();
            $table->foreignId('pair2_id')->nullable()->after('pair1_id')->constrained('interclub_pairs')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('interclub_matches', function (Blueprint $table) {
            $table->dropConstrainedForeignId('pair1_id');
            $table->dropConstrainedForeignId('pair2_id');
        });
        Schema::dropIfExists('interclub_pairs');
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn('matches_per_pair');
        });
    }
};
