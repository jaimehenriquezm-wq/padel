<?php

namespace App\Console\Commands;

use App\Enums\CategoryFormat;
use App\Enums\RegistrationStatus;
use App\Enums\Role;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\Tournament\AvailabilityService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\TournamentAdminService;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Torneo de prueba para ensayar sorteo, programación y cuadros con muchas parejas:
 * N categorías de M parejas con jugadores inventados (sin correo, así no reciben nada) y restricciones horarias al azar.
 * Con --borrar elimina el torneo y los jugadores inventados que solo estaban en él.
 */
class DemoTournament extends Command
{
    protected $signature = 'padelea:torneo-prueba {club : slug del club}
        {--categorias=6} {--parejas=15}
        {--desde= : primer día (Y-m-d); por defecto, el miércoles de la próxima semana}
        {--dias=5} {--restricciones=60 : % de parejas con alguna restricción}
        {--borrar= : slug del torneo de prueba a eliminar}';

    /** Nota en la ficha del club que marca a los jugadores inventados (para poder borrarlos). */
    public const MARK = 'Jugador de prueba (torneo de prueba)';

    protected $description = 'Crea (o borra) un torneo de prueba con parejas inventadas y restricciones al azar';

    protected const MEN = ['Matías', 'Benjamín', 'Vicente', 'Martín', 'Joaquín', 'Agustín', 'Tomás', 'Cristóbal', 'Sebastián', 'Felipe', 'Diego', 'Nicolás', 'Ignacio', 'Lucas', 'Maximiliano', 'Gabriel', 'Andrés', 'Pablo', 'Rodrigo', 'Francisco', 'Javier', 'Gonzalo', 'Alonso', 'Bastián', 'Camilo', 'Esteban', 'Hernán', 'Claudio', 'Mauricio', 'Cristián'];

    protected const WOMEN = ['Sofía', 'Isidora', 'Florencia', 'Antonia', 'Martina', 'Catalina', 'Javiera', 'Josefa', 'Fernanda', 'Valentina', 'Constanza', 'Francisca', 'Camila', 'Trinidad', 'Amanda', 'Emilia', 'Agustina', 'Macarena', 'Daniela', 'Paula', 'Carolina', 'Bárbara', 'Ignacia', 'Rocío', 'Pía', 'Magdalena', 'Victoria', 'Renata', 'Colomba', 'Alejandra'];

    protected const SURNAMES = ['González', 'Muñoz', 'Rojas', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Silva', 'Martínez', 'Sepúlveda', 'Morales', 'Rodríguez', 'López', 'Fuentes', 'Hernández', 'Torres', 'Araya', 'Flores', 'Espinoza', 'Valenzuela', 'Castillo', 'Tapia', 'Reyes', 'Gutiérrez', 'Castro', 'Pizarro', 'Álvarez', 'Vásquez', 'Sánchez', 'Fernández', 'Ramírez', 'Carrasco', 'Gómez', 'Cortés', 'Herrera', 'Núñez', 'Jara', 'Vergara', 'Rivera', 'Figueroa'];

    /** Nombre y rama de cada categoría de prueba (sin nivel: entra cualquiera). */
    protected const CATEGORIES = [['3ª Varones', 'm'], ['4ª Varones', 'm'], ['5ª Varones', 'm'], ['6ª Varones', 'm'], ['Damas B', 'f'], ['Mixto C', 'x'], ['Damas C', 'f'], ['2ª Varones', 'm']];

    public function handle(RegistrationService $registrations): int
    {
        $club = Club::where('slug', $this->argument('club'))->first();
        if (! $club) {
            $this->error('No existe ese club.');

            return self::FAILURE;
        }
        app(CurrentClub::class)->set($club);

        if ($slug = $this->option('borrar')) {
            return $this->destroy($club, $slug);
        }

        $start = $this->option('desde')
            ? CarbonImmutable::parse($this->option('desde'))
            : CarbonImmutable::now()->next(CarbonImmutable::WEDNESDAY)->addWeek();
        $days = max(1, (int) $this->option('dias'));
        $end = $start->addDays($days - 1);
        $nCats = min(count(self::CATEGORIES), max(1, (int) $this->option('categorias')));
        $pairs = max(2, (int) $this->option('parejas'));
        $pct = max(0, min(100, (int) $this->option('restricciones')));

        $tournament = DB::transaction(function () use ($club, $start, $end, $nCats, $pairs, $pct, $registrations) {
            $tournament = Tournament::create([
                'club_id' => $club->id, 'name' => 'Torneo de prueba '.$start->format('d/m'), 'type' => 'tournament',
                'starts_on' => $start->toDateString(), 'ends_on' => $end->toDateString(), 'status' => 'registration',
                // Oculto del sitio y sin ranking: es solo para ensayar.
                'is_public' => false, 'awards_ranking' => false,
                'allow_unavailability' => true, 'unavailability_mode' => 'flexible', 'require_accounts' => false,
                'description' => 'Torneo de prueba con parejas inventadas. Se puede borrar.',
            ]);
            $used = [];
            foreach (array_slice(self::CATEGORIES, 0, $nCats) as $i => [$name, $branch]) {
                $category = TournamentCategory::create([
                    'club_id' => $club->id, 'tournament_id' => $tournament->id, 'name' => $name,
                    'format' => CategoryFormat::GroupsKnockout, 'price' => 0, 'capacity' => $pairs, 'sort' => $i,
                ]);
                for ($p = 0; $p < $pairs; $p++) {
                    [$g1, $g2] = match ($branch) {
                        'f' => ['female', 'female'], 'x' => ['male', 'female'], default => ['male', 'male']
                    };
                    $reg = $registrations->register($category, $this->fakePlayer($club, $g1, $used), $this->fakePlayer($club, $g2, $used));
                    $reg->update(['status' => RegistrationStatus::Confirmed, 'unavailability' => random_int(1, 100) <= $pct ? $this->randomUnavailability($tournament) : null]);
                }
            }

            return $tournament;
        });

        $withRules = TournamentRegistration::where('club_id', $club->id)->whereHas('category', fn ($q) => $q->where('tournament_id', $tournament->id))
            ->whereNotNull('unavailability')->count();
        $this->info("Listo: «{$tournament->name}» ({$tournament->slug}), {$nCats} categorías × {$pairs} parejas, {$withRules} con restricciones.");
        $this->line('Está oculto del sitio y no da ranking. Para borrarlo: php artisan padelea:torneo-prueba '.$club->slug.' --borrar='.$tournament->slug);

        return self::SUCCESS;
    }

    protected function fakePlayer(Club $club, string $gender, array &$used): User
    {
        do {
            $first = $gender === 'female' ? self::WOMEN[array_rand(self::WOMEN)] : self::MEN[array_rand(self::MEN)];
            $name = $first.' '.self::SURNAMES[array_rand(self::SURNAMES)].' '.self::SURNAMES[array_rand(self::SURNAMES)];
        } while (isset($used[$name]));
        $used[$name] = true;
        // Sin correo ni contraseña: el sistema no tiene a dónde enviarle avisos y no puede ingresar.
        $user = User::create(['name' => User::FICTITIOUS_PREFIX.$name, 'email' => null, 'gender' => $gender, 'phone' => null, 'password' => null]);
        app(ClubSetupService::class)->addMember($club, $user, [Role::Player->value], ['notes' => self::MARK]);

        return $user;
    }

    /**
     * Restricciones típicas: no llega temprano un día de semana, no puede un día completo,
     * o el fin de semana solo puede en la tarde o en la mañana.
     *
     * @return list<array{date:string, from:?string, to:?string}>
     */
    protected function randomUnavailability(Tournament $tournament): array
    {
        $days = $tournament->days();
        $out = [];
        foreach (collect($days)->random(min(count($days), random_int(1, 2))) as $date) {
            $weekend = CarbonImmutable::parse($date)->isWeekend();
            $out[] = match (true) {
                random_int(1, 5) === 1 => ['date' => $date, 'from' => null, 'to' => null],          // todo el día
                $weekend && random_int(0, 1) === 0 => ['date' => $date, 'from' => null, 'to' => '14:00'], // no en la mañana
                $weekend => ['date' => $date, 'from' => '17:00', 'to' => null],                     // no en la tarde
                default => ['date' => $date, 'from' => null, 'to' => ['19:00', '20:00', '21:00'][random_int(0, 2)]], // llega tarde
            };
        }

        return app(AvailabilityService::class)->normalize($tournament, (array) $out);
    }

    protected function destroy(Club $club, string $slug): int
    {
        $tournament = Tournament::withoutGlobalScopes()->where('club_id', $club->id)->where('slug', $slug)->first();
        if (! $tournament || ! str_starts_with($tournament->name, 'Torneo de prueba')) {
            $this->error('No encontré ese torneo de prueba (solo se borran torneos llamados «Torneo de prueba…»).');

            return self::FAILURE;
        }
        $regs = TournamentRegistration::withoutGlobalScopes()->whereIn('tournament_category_id', $tournament->categories()->withoutGlobalScopes()->pluck('id'))->get();
        $ids = $regs->flatMap(fn ($r) => [$r->player1_id, $r->player2_id])->filter()->unique();
        // Solo jugadores inventados: sin correo, sin ingreso y marcados como prueba.
        $fake = User::whereIn('id', $ids)->whereNull('email')->whereNull('last_login_at')
            ->whereHas('memberships', fn ($q) => $q->where('club_id', $club->id)->where('notes', self::MARK))->pluck('id');

        DB::transaction(function () use ($tournament, $club, $fake) {
            // Un torneo de prueba se borra aunque se haya jugado hasta el final.
            $tournament->update(['status' => 'registration']);
            app(TournamentAdminService::class)->delete($tournament);
            ClubMembership::where('club_id', $club->id)->whereIn('user_id', $fake)->delete();
            User::whereIn('id', $fake)->whereDoesntHave('memberships')->delete();
        });
        $this->info("Borrado «{$tournament->name}» y {$fake->count()} jugadores de prueba.");

        return self::SUCCESS;
    }
}
