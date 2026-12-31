<?php

use App\Support\PersonName;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** Pasa a mayúsculas los nombres de personas ya registrados (los nuevos los formatea el cast UppercaseName). */
    public function up(): void
    {
        $columns = [
            'users' => 'name',
            'reservations' => 'guest_name',
            'reservation_participants' => 'name',
            'sales' => 'customer_name',
            'tournament_registrations' => 'team_name',
            'interclub_pairs' => 'names',
        ];
        foreach ($columns as $table => $column) {
            DB::table($table)->select(['id', $column])->whereNotNull($column)->chunkById(500, function ($rows) use ($table, $column) {
                foreach ($rows as $row) {
                    $name = PersonName::format($row->{$column});
                    if ($name !== $row->{$column}) {
                        DB::table($table)->where('id', $row->id)->update([$column => $name]);
                    }
                }
            });
        }
    }

    public function down(): void
    {
        // Sin vuelta atrás: no se guarda cómo estaba escrito cada nombre.
    }
};
