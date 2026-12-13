<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Torneos, americanos, inscripciones, sorteos, grupos, partidos y ranking.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tournaments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('slug');
            $table->string('type', 20)->default('tournament'); // tournament | americano | league
            $table->text('description')->nullable();
            $table->date('starts_on');
            $table->date('ends_on')->nullable();
            $table->dateTime('registration_closes_at')->nullable();
            $table->string('status', 20)->default('draft');
            $table->boolean('is_public')->default(true);
            $table->boolean('awards_ranking')->default(true);
            $table->string('cover_path')->nullable();
            $table->text('prizes')->nullable();
            $table->text('rules')->nullable();
            $table->foreignId('organizer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['club_id', 'slug']);
        });

        Schema::create('tournament_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('level', 20)->nullable();
            $table->string('gender', 10)->default('open');
            $table->string('format', 30);
            $table->unsignedSmallInteger('capacity')->default(16);
            $table->unsignedInteger('price')->default(0);
            $table->unsignedTinyInteger('group_size')->default(4);
            $table->unsignedTinyInteger('qualifiers_per_group')->default(2);
            $table->boolean('has_consolation')->default(false);
            $table->unsignedTinyInteger('rounds')->nullable(); // americano / mexicano
            $table->json('match_format')->nullable();
            $table->json('tiebreakers')->nullable();
            $table->string('status', 20)->default('registration');
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('tournament_registrations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->constrained()->cascadeOnDelete();
            $table->foreignId('player1_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('player2_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('team_name')->nullable();
            $table->unsignedSmallInteger('seed')->nullable();
            $table->string('status', 20)->default('pending');
            $table->boolean('looking_for_partner')->default(false);
            $table->unsignedInteger('price')->default(0);
            $table->unsignedInteger('paid')->default(0);
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('draws', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->constrained()->cascadeOnDelete();
            $table->string('type', 20); // pairs | groups | bracket | americano | mexicano_round
            $table->json('result');
            $table->foreignId('performed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('published_at')->nullable();
            $table->timestamps();
        });

        Schema::create('tournament_groups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->constrained()->cascadeOnDelete();
            $table->string('name', 30);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('tournament_group_registration', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_group_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_registration_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('sort')->default(0);
            $table->unique(['tournament_group_id', 'tournament_registration_id'], 'tgr_unique');
        });

        Schema::create('tournament_matches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_category_id')->constrained()->cascadeOnDelete();
            $table->string('stage', 20); // group | knockout | consolation | americano
            $table->foreignId('tournament_group_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedSmallInteger('round')->default(1);
            $table->unsignedSmallInteger('position')->default(1);
            $table->foreignId('team1_registration_id')->nullable()->constrained('tournament_registrations')->nullOnDelete();
            $table->foreignId('team2_registration_id')->nullable()->constrained('tournament_registrations')->nullOnDelete();
            $table->foreignId('team1_player1_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('team1_player2_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('team2_player1_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('team2_player2_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('court_id')->nullable()->constrained()->nullOnDelete();
            $table->dateTime('scheduled_at')->nullable();
            $table->unsignedSmallInteger('duration_minutes')->default(60);
            $table->string('status', 20)->default('pending');
            $table->json('score')->nullable();
            $table->unsignedSmallInteger('team1_games')->default(0);
            $table->unsignedSmallInteger('team2_games')->default(0);
            $table->unsignedTinyInteger('team1_sets')->default(0);
            $table->unsignedTinyInteger('team2_sets')->default(0);
            $table->unsignedTinyInteger('winner')->nullable();
            $table->unsignedBigInteger('next_match_id')->nullable()->index();
            $table->unsignedTinyInteger('next_slot')->nullable();
            $table->unsignedBigInteger('loser_next_match_id')->nullable();
            $table->unsignedTinyInteger('loser_next_slot')->nullable();
            $table->foreignId('court_block_id')->nullable()->constrained()->nullOnDelete();
            $table->string('notes')->nullable();
            $table->dateTime('started_at')->nullable();
            $table->dateTime('finished_at')->nullable();
            $table->timestamps();
            $table->index(['tournament_category_id', 'stage', 'round']);
        });

        Schema::create('ranking_point_rules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->string('tournament_type', 20);
            $table->string('stage_reached', 20);
            $table->unsignedInteger('points');
            $table->unique(['club_id', 'tournament_type', 'stage_reached'], 'rpr_unique');
        });

        Schema::create('ranking_points', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('tournament_category_id')->nullable()->constrained()->nullOnDelete();
            $table->string('level', 20)->nullable();
            $table->string('gender', 10)->default('open');
            $table->integer('points');
            $table->string('stage_reached', 20)->nullable();
            $table->string('reason')->nullable();
            $table->date('awarded_on');
            $table->date('expires_on')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['club_id', 'level', 'gender']);
        });
    }

    public function down(): void
    {
        foreach (['ranking_points', 'ranking_point_rules', 'tournament_matches', 'tournament_group_registration',
            'tournament_groups', 'draws', 'tournament_registrations', 'tournament_categories', 'tournaments'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
