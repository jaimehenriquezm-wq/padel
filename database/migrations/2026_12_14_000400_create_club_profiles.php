<?php

use App\Models\Club;
use App\Services\ProfileService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Perfil de personal de un club: un nombre y un conjunto de permisos del panel.
        Schema::create('club_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->string('key', 40);
            $table->string('name', 60);
            $table->string('description')->nullable();
            $table->json('permissions');
            $table->boolean('is_system')->default(false);
            $table->boolean('is_locked')->default(false);
            $table->unsignedSmallInteger('sort')->default(100);
            $table->timestamps();
            $table->unique(['club_id', 'key']);
        });

        // Los clubes existentes reciben los perfiles base con los mismos accesos que tenían los roles.
        foreach (Club::withTrashed()->get() as $club) {
            app(ProfileService::class)->ensureSystemProfiles($club);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('club_profiles');
    }
};
