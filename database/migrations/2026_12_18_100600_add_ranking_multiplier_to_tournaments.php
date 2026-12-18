<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Porcentaje de los puntos de ranking que entrega el torneo (100 = normal; 200 = puntos dobles). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->unsignedSmallInteger('ranking_multiplier')->default(100)->after('awards_ranking');
        });
    }

    public function down(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn('ranking_multiplier');
        });
    }
};
