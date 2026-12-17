<?php

namespace Database\Seeders;

use App\Enums\CategoryFormat;
use App\Enums\PaymentMethod;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Models\CoachProfile;
use App\Models\Court;
use App\Models\Expense;
use App\Models\OpeningHour;
use App\Models\Rate;
use App\Models\Sale;
use App\Models\StaffShift;
use App\Models\StockMovement;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\User;
use App\Services\CashRegisterService;
use App\Services\ClubSchedule;
use App\Services\ClubSetupService;
use App\Services\CoachSettlementService;
use App\Services\PaymentService;
use App\Services\ProductService;
use App\Services\RankingService;
use App\Services\ReservationService;
use App\Services\SanctionService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;

/**
 * Datos de demostración: Padelíssimo (club piloto) con 2 canchas techadas y 1 al aire libre.
 * Los precios y horarios son de ejemplo hasta confirmarlos con el club.
 * Claves de los usuarios de prueba: config('padelea.seed_password') y seed_admin_password (por defecto padelea2026)
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        mt_srand(2026);
        $setup = app(ClubSetupService::class);

        $super = User::create(['name' => 'Administración Padelea', 'email' => 'admin@padelea.cl', 'password' => config('padelea.seed_admin_password')]);
        $super->forceFill(['is_superadmin' => true])->save();

        // Datos públicos tomados de padelissimo.cl (13-12-2026). Precios, canchas y profesores aún sin confirmar con el club.
        $club = $setup->create([
            'name' => 'Padelíssimo',
            'slug' => 'padelissimo',
            'description' => 'Vive el pádel en canchas 100% panorámicas. Reserva tu hora, toma clases personalizadas y participa en nuestros campeonatos. Únicos en Quilpué con canchas panorámicas y cancha techada: llueva o haga sol, tu partido nunca se cancela.',
            'primary_color' => '#4ea117',
            'phone' => '+56987861844',
            'whatsapp' => '+56987861844',
            'email' => 'reservas@padelissimo.cl',
            'website' => 'https://padelissimo.cl',
            'instagram' => '@padelissimoclub',
            'address' => 'Los Almendros 2507, Teniente Serrano',
            'commune' => 'Quilpué',
            'city' => 'Quilpué',
            'region' => 'Valparaíso',
            'maps_url' => 'https://maps.app.goo.gl/VxWrUTQX826vdK8R6',
            'status' => 'active',
            'billing_cycle' => 'monthly',
            'paid_until' => today()->addDays(20),
            'online_booking_enabled' => true,
            'regulations' => "1. Llega 10 minutos antes de tu turno.\n2. Usa calzado de pádel o de suela lisa.\n3. Las cancelaciones sin cargo se hacen con 24 horas de anticipación.\n4. Respeta a rivales, compañeros y personal del club: las conductas antideportivas se sancionan.\n\n(Reglamento de ejemplo: falta confirmarlo con el club.)",
        ], ['name' => 'Dueño Padelíssimo', 'email' => 'dueno@padelissimo.cl', 'password' => config('padelea.seed_password')]);

        // Horario publicado: lunes a domingo de 7:30 a 21:30
        OpeningHour::where('club_id', $club->id)->update(['opens_at' => '07:30', 'closes_at' => '21:30', 'closed' => false]);

        // Logo oficial del sitio
        Storage::disk('public')->put("clubs/{$club->id}/logo.png", file_get_contents(database_path('seeders/assets/padelissimo-logo.png')));
        $club->update(['logo_path' => "clubs/{$club->id}/logo.png"]);
        app(CurrentClub::class)->set($club);

        $encargado = $this->user('Camila Rojas', 'encargado@padelissimo.cl', 'female');
        $setup->addMember($club, $encargado, [Role::Admin->value]);
        $recepcion = $this->user('Matías Soto', 'recepcion@padelissimo.cl', 'male');
        $setup->addMember($club, $recepcion, [Role::Reception->value, Role::Organizer->value]);
        $recepcion2 = $this->user('Fernanda Lagos', 'recepcion2@padelissimo.cl', 'female');
        $setup->addMember($club, $recepcion2, [Role::Reception->value]);

        $coaches = [];
        foreach ([['Diego Fuentes', 'hourly', 15000, null], ['Valentina Muñoz', 'percentage', 0, 60]] as $i => [$name, $mode, $rate, $pct]) {
            $coaches[$i] = $this->user($name, 'profe'.($i + 1).'@padelissimo.cl', $i ? 'female' : 'male');
            $setup->addMember($club, $coaches[$i], [Role::Coach->value, Role::Player->value], ['category' => '2ª']);
            CoachProfile::create(['club_id' => $club->id, 'user_id' => $coaches[$i]->id, 'pay_mode' => $mode, 'rate' => $rate, 'percentage' => $pct, 'class_price' => 25000]);
        }

        // Canchas
        $courts = [
            Court::create(['club_id' => $club->id, 'name' => 'Cancha 1', 'sort' => 1, 'indoor' => true, 'wall_type' => 'panoramic', 'durations' => [60, 90, 120], 'description' => 'Techada, panorámica.']),
            Court::create(['club_id' => $club->id, 'name' => 'Cancha 2', 'sort' => 2, 'indoor' => true, 'wall_type' => 'panoramic', 'durations' => [60, 90, 120], 'description' => 'Techada, panorámica.']),
            Court::create(['club_id' => $club->id, 'name' => 'Cancha 3', 'sort' => 3, 'indoor' => false, 'wall_type' => 'panoramic', 'durations' => [60, 90, 120], 'description' => 'Al aire libre, panorámica.']),
        ];

        // Tarifas de ejemplo: el sitio no publica precios
        Rate::create(['club_id' => $club->id, 'name' => 'Valle', 'weekdays' => [1, 2, 3, 4, 5], 'starts_at' => '07:30', 'ends_at' => '17:00', 'duration_minutes' => 90, 'price' => 18000, 'member_price' => 15000]);
        Rate::create(['club_id' => $club->id, 'name' => 'Punta', 'weekdays' => [1, 2, 3, 4, 5], 'starts_at' => '17:00', 'ends_at' => '21:30', 'duration_minutes' => 90, 'price' => 26000, 'member_price' => 22000]);
        Rate::create(['club_id' => $club->id, 'name' => 'Fin de semana', 'weekdays' => [6, 7], 'starts_at' => '07:30', 'ends_at' => '21:30', 'duration_minutes' => 90, 'price' => 24000, 'member_price' => 20000]);

        // Jugadores
        $names = ['Sebastián Pérez', 'Francisca González', 'Tomás Herrera', 'Javiera Díaz', 'Benjamín Silva', 'Catalina Morales', 'Vicente Castro', 'Antonia Reyes',
            'Joaquín Torres', 'Martina Flores', 'Agustín Vargas', 'Isidora Contreras', 'Lucas Espinoza', 'Florencia Sepúlveda', 'Maximiliano Navarro', 'Emilia Tapia',
            'Cristóbal Araya', 'Josefa Carrasco', 'Ignacio Figueroa', 'Sofía Muñoz', 'Felipe Jara', 'Amanda Vera', 'Nicolás Pizarro', 'Trinidad Cortés',
            'Gabriel Núñez', 'Renata Bravo', 'Matías Gallardo', 'Fernanda Lagos', 'Andrés Saavedra', 'Constanza Riquelme', 'Pablo Olivares', 'Daniela Fuentealba'];
        $categories = ['3ª', '4ª', '4ª', '5ª', '5ª', '6ª'];
        $players = [];
        foreach ($names as $i => $name) {
            $gender = $i % 2 ? 'female' : 'male';
            $players[] = $p = $this->user($name, 'jugador'.($i + 1).'@example.com', $gender, '+5698'.str_pad((string) (1000000 + $i * 7919), 7, '0', STR_PAD_LEFT));
            $setup->addMember($club, $p, [Role::Player->value], [
                'category' => $categories[$i % count($categories)],
                'side' => ['drive', 'reves', 'ambos'][$i % 3],
                'is_member' => $i < 10,
            ]);
        }
        $men = array_values(array_filter($players, fn ($p) => $p->gender === 'male'));

        $this->reservations($club, $courts, $players, $coaches, [$encargado, $recepcion]);
        $this->shifts($club, $encargado, $recepcion, $recepcion2);
        $this->tournaments($club, $courts, $players, $men);

        // Una sanción disciplinaria vigente de ejemplo
        app(SanctionService::class)->apply($club, $players[30], [
            'type' => 'temporary', 'scope' => 'all', 'reason' => 'verbal_aggression',
            'description' => 'Insultos reiterados al rival y al árbitro en la final del americano de noviembre.',
            'starts_at' => now()->subDays(3), 'ends_at' => now()->addDays(27),
        ], $encargado);

        // Liquidación del mes pasado del profesor
        rescue(fn () => app(CoachSettlementService::class)->generate($club, $coaches[0], today()->subMonthNoOverflow()->startOfMonth(), today()->subMonthNoOverflow()->endOfMonth()), report: false);

        app(CurrentClub::class)->set(null);

        // Un segundo club para comprobar el aislamiento entre clubes
        $setup->create(['name' => 'Club Demo Viña', 'slug' => 'demo-vina', 'city' => 'Viña del Mar', 'status' => 'trial', 'primary_color' => '#7c3aed'],
            ['name' => 'Dueña Demo', 'email' => 'demo@padelea.cl', 'password' => config('padelea.seed_password')]);
    }

    protected function user(string $name, string $email, ?string $gender = null, ?string $phone = null): User
    {
        return User::create(['name' => $name, 'email' => $email, 'gender' => $gender, 'phone' => $phone, 'password' => config('padelea.seed_password'), 'email_verified_at' => now()]);
    }

    protected function reservations($club, array $courts, array $players, array $coaches, array $staff): void
    {
        $svc = app(ReservationService::class);
        $pay = app(PaymentService::class);
        $methods = [PaymentMethod::Cash, PaymentMethod::Transfer, PaymentMethod::Debit, PaymentMethod::Transfer, PaymentMethod::Credit];
        $now = CarbonImmutable::now();

        // Caja abierta hoy por la encargada
        auth()->setUser($staff[0]);
        app(CashRegisterService::class)->open($club, 30000, $staff[0]);

        // Popularidad distinta por cancha: la 1 se arrienda más que la 3 (aire libre)
        $weights = [0 => 0.85, 1 => 0.7, 2 => 0.45];
        for ($d = -30; $d <= 7; $d++) {
            $day = CarbonImmutable::today()->addDays($d);
            $starts = $day->isWeekend() ? ['09:00', '10:30', '12:00', '16:00', '17:30', '19:00'] : ['07:30', '09:00', '10:30', '17:00', '18:30', '20:00'];
            foreach ($courts as $ci => $court) {
                foreach ($starts as $si => $time) {
                    $prime = $time >= '17:00' || $day->isWeekend();
                    $chance = $weights[$ci] * ($prime ? 1 : 0.45) * ($d > 0 ? 0.6 : 1);
                    if (mt_rand(0, 100) / 100 > $chance) {
                        continue;
                    }
                    $holder = $players[mt_rand(0, count($players) - 1)];
                    $isClass = ! $prime && mt_rand(0, 10) < 3;
                    $start = $day->setTimeFromTimeString($time);
                    try {
                        auth()->setUser($staff[mt_rand(0, 1)]);
                        $r = $svc->create($club, [
                            'court_id' => $court->id, 'starts_at' => $start, 'minutes' => 90,
                            'user_id' => $holder->id,
                            'coach_id' => $isClass ? $coaches[mt_rand(0, 1)]->id : null,
                            'type' => $isClass ? 'class' : 'normal',
                            'price' => $isClass ? 25000 : null,
                            'discount' => mt_rand(0, 20) === 0 ? 3000 : 0,
                            'discount_reason' => 'Cliente frecuente',
                            'participants' => array_map(fn ($p) => ['user_id' => $p->id], array_slice($players, mt_rand(0, 28), mt_rand(1, 10) <= 7 ? 3 : mt_rand(0, 2))),
                        ], auth()->user());
                    } catch (BusinessRuleException) {
                        continue;
                    }
                    if ($start->lt($now)) {
                        $roll = mt_rand(0, 100);
                        if ($roll < 4) {
                            $r->update(['status' => 'no_show']);
                        } elseif ($roll < 8) {
                            $r->update(['status' => 'late_cancelled', 'cancellation_charge' => $r->total, 'cancelled_at' => $start->subHours(3)]);

                            continue;
                        } else {
                            $r->update(['status' => 'played']);
                        }
                        if ($roll > 6 && $r->total > 0) {
                            $payment = $pay->register($r->fresh(), $r->total, $methods[mt_rand(0, 4)], auth()->user());
                            $payment->update(['paid_at' => $start->addMinutes(80), 'cash_register_id' => $start->isToday() ? $payment->cash_register_id : null]);
                        }
                    } elseif ($d <= 1 && mt_rand(0, 3) === 0 && $r->total > 0) {
                        $pay->register($r, (int) round($r->total / 2), PaymentMethod::Transfer, auth()->user(), 'Abono');
                    }
                }
            }
        }

        // Ventas de mesón de los últimos 60 días: la mayoría asociadas a un jugador; algunas anotadas a la cuenta.
        auth()->setUser($staff[1]);
        // Catálogo con stock: cada venta descuenta (el arriendo no lleva stock). Quedan algunos con poco stock.
        $productService = app(ProductService::class);
        $products = [];
        foreach ([
            ['Arriendo de paletas', 'rental', 3000, null, 0, null],
            ['Tubo de pelotas', 'balls', 6500, 4200, 70, 10],
            ['Bebida', 'drinks', 1500, 700, 150, 20],
            ['Agua', 'drinks', 1000, 400, 130, 20],
            ['Grip', 'equipment', 3500, 1800, 48, 5],
            ['Barra de cereal', 'food', 1200, 600, 60, 10],
        ] as [$name, $cat, $price, $cost, $stock, $min]) {
            $products[$name] = $productService->save($club, ['name' => $name, 'category' => $cat, 'price' => $price, 'cost' => $cost,
                'stock' => $stock, 'min_stock' => $min], $staff[1]);
        }
        StockMovement::withoutGlobalScopes()->where('club_id', $club->id)->update(['created_at' => now()->subDays(61)]);
        $catalog = [['Arriendo de paletas', 3000], ['Tubo de pelotas', 6500], ['Bebida', 1500], ['Agua', 1000], ['Grip', 3500], ['Barra de cereal', 1200]];
        $regulars = array_slice($players, 0, 12);
        for ($d = 60; $d >= 0; $d--) {
            foreach (range(1, mt_rand(2, 6)) as $i) {
                [$concept, $price] = $catalog[mt_rand(0, count($catalog) - 1)];
                $q = $concept === 'Bebida' || $concept === 'Agua' ? mt_rand(1, 4) : 1;
                $buyer = mt_rand(0, 9) < 8 ? $regulars[min(mt_rand(0, 11), mt_rand(0, 11))] : null;
                $soldAt = now()->subDays($d)->setTime(mt_rand(9, 22), mt_rand(0, 59));
                if ($soldAt->isFuture()) {
                    $soldAt = now();
                }
                $product = $products[$concept];
                if ($product->track_stock && $product->stock < $q) {
                    continue; // agotado: ese día no se vendió
                }
                $sale = Sale::create(['club_id' => $club->id, 'product_id' => $product->id, 'concept' => $concept, 'quantity' => $q, 'unit_price' => $price, 'total' => $q * $price,
                    'user_id' => $buyer?->id, 'customer_name' => $buyer ? null : (mt_rand(0, 1) ? 'Visita' : null), 'sold_by' => $staff[1]->id, 'sold_at' => $soldAt]);
                $productService->consume($product, $q, $sale, $staff[1]);
                StockMovement::withoutGlobalScopes()->where('sale_id', $sale->id)->update(['created_at' => $soldAt]);
                if ($buyer && $d < 20 && mt_rand(0, 6) === 0) {
                    continue; // anotada a la cuenta
                }
                $payment = $pay->register($sale, $sale->total, $d === 0 ? PaymentMethod::Cash : $methods[mt_rand(0, 3)], $staff[1]);
                $payment->update(['paid_at' => $soldAt, 'cash_register_id' => $d === 0 ? $payment->cash_register_id : null]);
            }
        }

        // Gastos fijos de los últimos tres meses y variables del período.
        $fixed = [['rent', 'Arriendo del galpón', 1800000, 1], ['salaries', 'Sueldo recepción', 650000, 30], ['internet', 'Internet fibra', 32990, 10],
            ['phone', 'Plan celular del club', 18990, 10], ['software', 'Sistema de reservas', 49000, 5], ['insurance', 'Seguro de responsabilidad civil', 45000, 15],
            ['accounting', 'Contador', 120000, 28], ['security', 'Alarma y monitoreo', 29900, 12]];
        foreach ([2, 1, 0] as $back) {
            $month = today()->startOfMonth()->subMonths($back);
            foreach ($fixed as [$cat, $desc, $amount, $day]) {
                $date = $month->copy()->day(min($day, $month->daysInMonth));
                if ($date->isFuture()) {
                    continue;
                }
                Expense::create(['club_id' => $club->id, 'category' => $cat, 'description' => $desc, 'amount' => $amount, 'method' => 'transfer', 'spent_on' => $date, 'created_by' => $staff[0]->id]);
            }
            foreach ([['electricity', 'Cuenta de luz', mt_rand(160, 230) * 1000, 18], ['water', 'Cuenta de agua', mt_rand(35, 60) * 1000, 20], ['cleaning', 'Productos de aseo', mt_rand(25, 45) * 1000, 8],
                ['stock', 'Reposición de bebidas', mt_rand(80, 140) * 1000, 3], ['maintenance', 'Cepillado y arena de canchas', mt_rand(60, 120) * 1000, 22]] as [$cat, $desc, $amount, $day]) {
                $date = $month->copy()->day(min($day, $month->daysInMonth));
                if ($date->isFuture()) {
                    continue;
                }
                Expense::create(['club_id' => $club->id, 'category' => $cat, 'description' => $desc.' '.$date->translatedFormat('F'), 'amount' => $amount, 'method' => 'transfer', 'spent_on' => $date, 'created_by' => $staff[0]->id]);
            }
        }
        Expense::create(['club_id' => $club->id, 'category' => 'supplies', 'description' => 'Cajas de pelotas', 'amount' => 48000, 'method' => 'transfer', 'spent_on' => today()->subDays(5), 'created_by' => $staff[0]->id]);
        auth()->logout();
    }

    /** Turnos del personal: 4 semanas atrás y 2 adelante; el sábado próximo queda una tarde sin cubrir. */
    protected function shifts($club, User $encargado, User $recepcion, User $recepcion2): void
    {
        $schedule = app(ClubSchedule::class);
        $monday = today()->startOfWeek()->subWeeks(4);
        for ($d = $monday; $d->lte(today()->startOfWeek()->addWeeks(2)->endOfWeek()); $d = $d->copy()->addDay()) {
            if (! $hours = $schedule->hoursFor($club, $d)) {
                continue;
            }
            [$open, $close] = [$hours[0]->format('H:i'), $hours[1]->format('H:i') === '00:00' ? '00:00' : $hours[1]->format('H:i')];
            $weekend = $d->isoWeekday() >= 6;
            $plan = $weekend
                ? [[$open, '15:00', 'Mañana', [$recepcion2]], ['15:00', $close, 'Tarde', [$recepcion, $recepcion2]]]
                : [[$open, '15:00', 'Mañana', [$recepcion2]], ['15:00', $close, 'Tarde', [$recepcion]], ['17:00', '21:00', 'Refuerzo', [$encargado]]];
            foreach ($plan as [$start, $end, $label, $people]) {
                if ($label === 'Tarde' && $d->isSameDay(today()->startOfWeek()->addDays(5))) {
                    continue; // hueco a propósito para ver la cobertura incompleta
                }
                $shift = StaffShift::create(['club_id' => $club->id, 'date' => $d->toDateString(), 'starts_at' => $start, 'ends_at' => $end, 'label' => $label, 'created_by' => $encargado->id]);
                $shift->users()->sync(collect($people)->mapWithKeys(fn ($u) => [$u->id => ['attended' => ! ($d->lt(today()) && mt_rand(0, 40) === 0)]])->all());
            }
        }
    }

    protected function tournaments($club, array $courts, array $players, array $men): void
    {
        $reg = app(RegistrationService::class);
        $draws = app(DrawService::class);
        $results = app(MatchResultService::class);
        $ranking = app(RankingService::class);
        $scores = [[[6, 3], [6, 4]], [[6, 4], [3, 6], [10, 7]], [[7, 5], [6, 2]], [[4, 6], [6, 3], [10, 8]], [[6, 1], [6, 2]], [[3, 6], [4, 6]]];

        // 1) Americano de noviembre: finalizado, con ranking asignado
        $americano = Tournament::create(['club_id' => $club->id, 'name' => 'Americano de Noviembre', 'type' => 'americano',
            'starts_on' => today()->subDays(20), 'ends_on' => today()->subDays(20), 'status' => 'registration',
            'description' => 'Americano mixto de 3 horas. Parejas rotativas en cada ronda.']);
        $cat = TournamentCategory::create(['club_id' => $club->id, 'tournament_id' => $americano->id, 'name' => 'Mixto abierto', 'level' => null,
            'format' => CategoryFormat::Americano, 'capacity' => 12, 'price' => 12000, 'rounds' => 5, 'gender' => 'mixed']);
        foreach (array_slice($players, 0, 12) as $p) {
            $r = $reg->register($cat, $p);
            app(PaymentService::class)->register($r, 12000, PaymentMethod::Transfer);
        }
        $draws->generate($cat, null, 3);
        foreach ($cat->matches()->get() as $m) {
            $a = mt_rand(8, 16);
            $results->record($m, [[$a, 24 - $a === $a ? $a + 1 : 24 - $a]]);
        }
        $ranking->closeTournament($americano->fresh());

        // 2) Torneo de Verano: en juego, grupos + llave
        $torneo = Tournament::create(['club_id' => $club->id, 'name' => 'Torneo de Verano Padelíssimo', 'type' => 'tournament',
            'starts_on' => today()->subDay(), 'ends_on' => today()->addDay(), 'status' => 'registration',
            'description' => 'Fase de grupos y llave final. Partidos al mejor de 3 sets con súper tie-break.', 'prizes' => 'Campeones: trofeo y $100.000 en crédito para canchas. Finalistas: medallas.']);
        $varones = TournamentCategory::create(['club_id' => $club->id, 'tournament_id' => $torneo->id, 'name' => '3ª Varones', 'level' => '3ª',
            'gender' => 'male', 'format' => CategoryFormat::GroupsKnockout, 'capacity' => 8, 'price' => 30000, 'group_size' => 4, 'qualifiers_per_group' => 2]);
        $mixto = TournamentCategory::create(['club_id' => $club->id, 'tournament_id' => $torneo->id, 'name' => 'Mixto', 'level' => null,
            'gender' => 'mixed', 'format' => CategoryFormat::Knockout, 'capacity' => 8, 'price' => 30000]);

        for ($i = 0; $i < 8; $i++) {
            $r = $reg->register($varones, $men[$i * 2 % count($men)], $men[($i * 2 + 1) % count($men)]);
            app(PaymentService::class)->register($r, $i < 6 ? 30000 : 15000, PaymentMethod::Transfer);
        }
        $women = array_values(array_filter($players, fn ($p) => $p->gender === 'female'));
        for ($i = 0; $i < 6; $i++) {
            $reg->register($mixto, $men[($i + 3) % count($men)], $women[$i]);
        }
        $draws->generate($varones);
        $draws->generate($mixto);

        $scheduler = app(SchedulingService::class);
        $scheduler->schedule($torneo->fresh(), [$courts[0]->id, $courts[1]->id], today()->subDay()->toDateString(), '09:00', '21:30', 90);
        $scheduler->schedule($torneo->fresh(), [$courts[0]->id, $courts[1]->id], today()->toDateString(), '09:00', '21:30', 90);

        // Grupos jugados y llave generada; semifinales a medio jugar
        foreach ($varones->matches()->where('stage', 'group')->get() as $k => $m) {
            $results->record($m->fresh(), $scores[$k % count($scores)]);
        }
        $draws->generateKnockoutFromGroups($varones->fresh());
        $scheduler->schedule($torneo->fresh(), [$courts[0]->id, $courts[1]->id], today()->addDay()->toDateString(), '10:00', '21:30', 90);
        $semi = $varones->matches()->where('stage', 'knockout')->where('round', 1)->orderBy('position')->get();
        $results->record($semi[0]->fresh(), [[6, 4], [7, 6]]);
        $results->live($semi[1]->fresh(), [[6, 3], [2, 3]]);

        foreach ($mixto->matches()->where('round', 1)->where('status', '!=', 'bye')->get() as $k => $m) {
            $results->record($m->fresh(), $scores[$k]);
        }

        // 3) Próximo americano con inscripciones abiertas
        $proximo = Tournament::create(['club_id' => $club->id, 'name' => 'Americano Nocturno de Fin de Año', 'type' => 'americano',
            'starts_on' => today()->addDays(10), 'ends_on' => today()->addDays(10), 'registration_closes_at' => today()->addDays(8)->setTime(20, 0),
            'status' => 'registration', 'description' => 'Americano de 18:00 a 21:30 con música y premios sorpresa.']);
        $c3 = TournamentCategory::create(['club_id' => $club->id, 'tournament_id' => $proximo->id, 'name' => 'Abierto', 'level' => null,
            'format' => CategoryFormat::Mexicano, 'capacity' => 16, 'price' => 15000, 'rounds' => 6]);
        foreach (array_slice($players, 12, 9) as $p) {
            $reg->register($c3, $p);
        }
    }
}
