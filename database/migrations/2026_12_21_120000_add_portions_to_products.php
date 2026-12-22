<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Productos que se venden por partes de otro (p. ej. «1/4 de tarro» sale del stock de «Tarro de pelotas»).
 * open_portions guarda las partes que quedan del último que se abrió.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->foreignId('stock_source_id')->nullable()->after('stock')->constrained('products')->nullOnDelete();
            $table->unsignedSmallInteger('portions')->nullable()->after('stock_source_id');
            $table->unsignedSmallInteger('open_portions')->default(0)->after('portions');
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropConstrainedForeignId('stock_source_id');
            $table->dropColumn(['portions', 'open_portions']);
        });
    }
};
