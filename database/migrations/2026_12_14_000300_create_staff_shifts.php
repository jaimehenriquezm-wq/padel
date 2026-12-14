<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Turno del personal: un tramo horario de un día, con una o más personas asignadas.
        Schema::create('staff_shifts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->string('starts_at', 5);
            $table->string('ends_at', 5);
            $table->string('label', 40)->nullable();
            $table->string('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['club_id', 'date']);
        });

        Schema::create('staff_shift_user', function (Blueprint $table) {
            $table->id();
            $table->foreignId('staff_shift_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->boolean('attended')->default(true);
            $table->unique(['staff_shift_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_shift_user');
        Schema::dropIfExists('staff_shifts');
    }
};
