<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Catálogo de productos del club con control de stock opcional, y su historial de movimientos. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('category', 20)->default('other');
            $table->unsignedInteger('price')->default(0);
            // Costo unitario de referencia: sirve para sugerir el monto del gasto al ingresar mercadería.
            $table->unsignedInteger('cost')->nullable();
            $table->boolean('track_stock')->default(true);
            $table->integer('stock')->default(0);
            $table->unsignedInteger('min_stock')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->index(['club_id', 'active']);
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('type', 12); // sale, restock, adjustment
            $table->integer('quantity'); // con signo: + entra, − sale
            $table->integer('stock_after');
            $table->foreignId('sale_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('expense_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('note')->nullable();
            $table->timestamps();
            $table->index(['product_id', 'created_at']);
        });

        Schema::table('sales', function (Blueprint $table) {
            $table->foreignId('product_id')->nullable()->after('club_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->dropConstrainedForeignId('product_id');
        });
        Schema::dropIfExists('stock_movements');
        Schema::dropIfExists('products');
    }
};
