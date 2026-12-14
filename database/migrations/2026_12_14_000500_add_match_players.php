<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Jugadores de la cancha: cupos 1–4 por reserva, cada uno con su descuento y lo que ha pagado. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reservation_participants', function (Blueprint $table) {
            $table->unsignedTinyInteger('slot')->nullable()->after('reservation_id');
            $table->unsignedInteger('discount')->default(0);
            $table->string('discount_reason')->nullable();
            $table->unsignedInteger('paid')->default(0);
            $table->index(['reservation_id', 'slot']);
        });
        Schema::table('payments', function (Blueprint $table) {
            $table->foreignId('reservation_participant_id')->nullable()->after('payable_id')->constrained()->nullOnDelete();
        });

        // Reservas existentes: el titular pasa a ser el jugador 1 y los acompañantes, los siguientes.
        DB::table('reservations')->whereIn('type', ['normal', 'fixed'])->orderBy('id')
            ->select(['id', 'user_id', 'guest_name', 'guest_phone'])
            ->chunkById(500, function ($rows) {
                foreach ($rows as $r) {
                    $existing = DB::table('reservation_participants')->where('reservation_id', $r->id)->orderBy('id')->pluck('id');
                    if ($r->user_id || $r->guest_name) {
                        DB::table('reservation_participants')->insert([
                            'reservation_id' => $r->id, 'slot' => 1, 'user_id' => $r->user_id,
                            'name' => $r->user_id ? null : $r->guest_name, 'phone' => $r->user_id ? null : $r->guest_phone,
                        ]);
                    }
                    foreach ($existing as $i => $id) {
                        DB::table('reservation_participants')->where('id', $id)->update(['slot' => $i + 2]);
                    }
                }
            });
    }

    public function down(): void
    {
        Schema::table('payments', fn (Blueprint $t) => $t->dropConstrainedForeignId('reservation_participant_id'));
        DB::table('reservation_participants')->where('slot', 1)->delete();
        Schema::table('reservation_participants', function (Blueprint $table) {
            $table->dropIndex(['reservation_id', 'slot']);
            $table->dropColumn(['slot', 'discount', 'discount_reason', 'paid']);
        });
    }
};
