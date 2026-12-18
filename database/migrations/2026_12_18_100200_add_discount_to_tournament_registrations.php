<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Rebaja en la inscripción (monto y motivo): se descuenta del valor a pagar. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournament_registrations', function (Blueprint $table) {
            $table->unsignedInteger('discount')->default(0)->after('price');
            $table->string('discount_reason', 255)->nullable()->after('discount');
        });
    }

    public function down(): void
    {
        Schema::table('tournament_registrations', function (Blueprint $table) {
            $table->dropColumn(['discount', 'discount_reason']);
        });
    }
};
