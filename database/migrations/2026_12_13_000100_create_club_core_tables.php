<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Clubes (tenants), membresías, profesores, canchas, horarios, tarifas y bloqueos.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clubs', function (Blueprint $table) {
            $table->id();
            // Identidad
            $table->string('name');
            $table->string('legal_name')->nullable();
            $table->string('rut', 12)->nullable();
            $table->string('slug')->unique();
            $table->string('logo_path')->nullable();
            $table->string('cover_path')->nullable();
            $table->string('primary_color', 9)->default('#0f766e');
            $table->text('description')->nullable();
            // Contacto
            $table->string('phone', 30)->nullable();
            $table->string('whatsapp', 30)->nullable();
            $table->string('email')->nullable();
            $table->string('admin_email')->nullable();
            // Redes
            $table->string('website')->nullable();
            $table->string('instagram')->nullable();
            $table->string('facebook')->nullable();
            $table->string('tiktok')->nullable();
            // Ubicación
            $table->string('address')->nullable();
            $table->string('commune')->nullable();
            $table->string('city')->nullable();
            $table->string('region')->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->string('maps_url')->nullable();
            // Operación
            $table->string('timezone')->default('America/Santiago');
            $table->string('currency', 3)->default('CLP');
            $table->json('settings')->nullable();
            $table->text('regulations')->nullable();
            // Plataforma
            $table->string('status', 20)->default('trial');
            $table->string('plan')->nullable();
            $table->date('trial_ends_on')->nullable();
            $table->string('billing_cycle', 10)->default('monthly'); // monthly | annual
            $table->unsignedInteger('plan_price')->default(0);
            $table->date('paid_until')->nullable();
            $table->text('billing_notes')->nullable();
            // Flow (fase 2): cada club cobra en su propia cuenta
            $table->text('flow_api_key')->nullable();
            $table->text('flow_secret_key')->nullable();
            $table->boolean('flow_sandbox')->default(true);
            $table->boolean('online_booking_enabled')->default(true);
            $table->timestamps();
            $table->softDeletes();
        });

        // Pagos de los clubes a la plataforma (mensualidad o anualidad)
        Schema::create('subscription_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->string('cycle', 10);
            $table->date('period_start');
            $table->date('period_end');
            $table->unsignedInteger('amount');
            $table->string('method', 20)->default('transfer');
            $table->date('paid_on');
            $table->string('notes')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('club_user', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->json('roles');
            $table->string('category', 20)->nullable();
            $table->string('side', 10)->nullable();
            $table->boolean('is_member')->default(false);
            $table->date('member_until')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->unique(['club_id', 'user_id']);
        });

        Schema::create('coach_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('pay_mode', 20)->default('hourly');
            $table->unsignedInteger('rate')->default(0);
            $table->decimal('percentage', 5, 2)->nullable();
            $table->unsignedInteger('class_price')->default(0);
            $table->text('bank_details')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->unique(['club_id', 'user_id']);
        });

        Schema::create('courts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedSmallInteger('sort')->default(0);
            $table->boolean('indoor')->default(false);
            $table->string('wall_type', 10)->default('glass');
            $table->boolean('is_single')->default(false);
            $table->string('surface')->nullable();
            $table->boolean('has_lighting')->default(true);
            $table->unsignedInteger('lighting_surcharge')->default(0);
            $table->string('status', 20)->default('active');
            $table->json('durations');
            $table->text('description')->nullable();
            $table->string('photo_path')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('opening_hours', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('weekday'); // 1 = lunes … 7 = domingo (ISO)
            $table->time('opens_at')->nullable();
            $table->time('closes_at')->nullable();
            $table->boolean('closed')->default(false);
            $table->unique(['club_id', 'weekday']);
        });

        Schema::create('special_days', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->string('name')->nullable();
            $table->boolean('closed')->default(true);
            $table->time('opens_at')->nullable();
            $table->time('closes_at')->nullable();
            $table->unique(['club_id', 'date']);
        });

        Schema::create('rates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('court_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->json('weekdays');
            $table->time('starts_at');
            $table->time('ends_at');
            $table->unsignedSmallInteger('duration_minutes');
            $table->unsignedInteger('price');
            $table->unsignedInteger('member_price')->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_until')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('court_blocks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained()->cascadeOnDelete();
            $table->foreignId('court_id')->constrained()->cascadeOnDelete();
            $table->dateTime('starts_at');
            $table->dateTime('ends_at');
            $table->string('reason', 20)->default('maintenance');
            $table->string('notes')->nullable();
            $table->unsignedBigInteger('tournament_id')->nullable()->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['court_id', 'starts_at']);
        });
    }

    public function down(): void
    {
        foreach (['court_blocks', 'rates', 'special_days', 'opening_hours', 'courts', 'coach_profiles', 'club_user', 'subscription_payments', 'clubs'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
