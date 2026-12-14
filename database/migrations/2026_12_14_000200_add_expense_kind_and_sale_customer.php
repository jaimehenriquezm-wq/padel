<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('expenses', function (Blueprint $table) {
            $table->string('kind', 10)->default('variable')->after('category');
            $table->index(['club_id', 'spent_on']);
        });
        DB::table('expenses')->whereIn('category', ['salaries', 'rent'])->update(['kind' => 'fixed']);

        Schema::table('sales', function (Blueprint $table) {
            $table->string('customer_name')->nullable()->after('user_id');
            $table->index(['club_id', 'sold_at']);
        });
    }

    public function down(): void
    {
        Schema::table('expenses', function (Blueprint $table) {
            $table->dropIndex(['club_id', 'spent_on']);
            $table->dropColumn('kind');
        });
        Schema::table('sales', function (Blueprint $table) {
            $table->dropIndex(['club_id', 'sold_at']);
            $table->dropColumn('customer_name');
        });
    }
};
