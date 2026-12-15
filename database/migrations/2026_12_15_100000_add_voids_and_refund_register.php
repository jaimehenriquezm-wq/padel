<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Ventas anuladas (dejan de ser deuda y devuelven el stock) y reembolsos que salen de la caja del día.
 * refund_register_id: caja abierta desde la que se devolvió el dinero (se descuenta de su esperado).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->dateTime('voided_at')->nullable()->after('sold_at');
            $table->foreignId('voided_by')->nullable()->after('voided_at')->constrained('users')->nullOnDelete();
            $table->string('void_reason')->nullable()->after('voided_by');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->dateTime('refunded_at')->nullable()->after('paid_at');
            $table->foreignId('refunded_by')->nullable()->after('refunded_at')->constrained('users')->nullOnDelete();
            $table->foreignId('refund_register_id')->nullable()->after('refunded_by')->constrained('cash_registers')->nullOnDelete();
        });

        // Los reembolsos anteriores se dan por devueltos desde la misma caja del cobro (así su esperado no cambia).
        DB::table('payments')->where('status', 'refunded')->whereNotNull('cash_register_id')
            ->update(['refund_register_id' => DB::raw('cash_register_id')]);
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('refund_register_id');
            $table->dropConstrainedForeignId('refunded_by');
            $table->dropColumn('refunded_at');
        });
        Schema::table('sales', function (Blueprint $table) {
            $table->dropConstrainedForeignId('voided_by');
            $table->dropColumn(['voided_at', 'void_reason']);
        });
    }
};
