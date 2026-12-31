<?php

use App\Console\Commands\DemoTournament;
use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** Marca en el nombre a los jugadores inventados del torneo de prueba (los nuevos ya se crean marcados). */
    public function up(): void
    {
        $this->rename(fn (string $name) => str_starts_with($name, User::FICTITIOUS_PREFIX) ? $name : User::FICTITIOUS_PREFIX.$name);
    }

    public function down(): void
    {
        $this->rename(fn (string $name) => str_starts_with($name, User::FICTITIOUS_PREFIX) ? substr($name, strlen(User::FICTITIOUS_PREFIX)) : $name);
    }

    private function rename(Closure $format): void
    {
        // Solo cuentas creadas por el comando del torneo de prueba: tienen su nota y nunca un correo.
        $ids = DB::table('club_user')->where('notes', DemoTournament::MARK)->pluck('user_id');
        foreach (DB::table('users')->whereIn('id', $ids)->whereNull('email')->get(['id', 'name']) as $user) {
            $name = $format($user->name);
            DB::table('users')->where('id', $user->id)->update(['name' => $name]);
            DB::table('sales')->where('user_id', $user->id)->whereNotNull('customer_name')->update(['customer_name' => $name]);
        }
    }
};
