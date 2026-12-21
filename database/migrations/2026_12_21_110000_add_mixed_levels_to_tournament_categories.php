<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Mixtos: qué categorías de hombres y de mujeres pueden jugar ({men: [...], women: [...]}). Vacío = todas. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournament_categories', function (Blueprint $table) {
            $table->json('mixed_levels')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tournament_categories', function (Blueprint $table) {
            $table->dropColumn('mixed_levels');
        });
    }
};
