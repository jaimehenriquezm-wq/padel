<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reservations', function (Blueprint $table) {
            $table->dateTime('reminded_at')->nullable()->after('cancellation_charge');
        });
        Schema::table('club_user', function (Blueprint $table) {
            $table->dateTime('invited_at')->nullable()->after('active');
        });
    }

    public function down(): void
    {
        Schema::table('reservations', fn (Blueprint $table) => $table->dropColumn('reminded_at'));
        Schema::table('club_user', fn (Blueprint $table) => $table->dropColumn('invited_at'));
    }
};
