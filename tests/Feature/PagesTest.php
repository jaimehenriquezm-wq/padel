<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\Court;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Recorre todas las páginas con los datos de demostración y comprueba permisos por rol. */
class PagesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_paginas_publicas_del_club(): void
    {
        $t = Tournament::withoutGlobalScopes()->where('name', 'like', 'Torneo de Verano%')->first();
        $m = TournamentMatch::withoutGlobalScopes()->whereNotNull('winner')->whereNotNull('team1_registration_id')->first();
        foreach (['/', '/c/padelissimo', '/c/padelissimo/torneos', "/c/padelissimo/torneos/{$t->slug}", "/c/padelissimo/torneos/{$t->slug}/tv",
            '/c/padelissimo/ranking', '/c/padelissimo/reservar', '/login', '/register'] as $url) {
            $this->get($url)->assertOk();
        }
        $mt = Tournament::withoutGlobalScopes()->find($m->category()->withoutGlobalScopes()->first()->tournament_id);
        $this->get("/c/padelissimo/torneos/{$mt->slug}/partidos/{$m->id}")->assertOk();
        $this->get('/c/no-existe')->assertNotFound();
    }

    public function test_portada_destaca_al_primer_club(): void
    {
        $this->get('/')->assertOk()->assertInertia(fn ($p) => $p->where('founding.slug', 'padelissimo')
            ->where('clubs.0.slug', 'padelissimo')->where('clubs.0.founding', true));

        config(['padelea.founding_club' => 'no-existe']);
        $this->get('/')->assertOk()->assertInertia(fn ($p) => $p->where('founding', null));
    }

    public function test_paginas_del_panel_para_el_dueno(): void
    {
        $owner = User::where('email', 'dueno@padelissimo.cl')->first();
        $t = Tournament::withoutGlobalScopes()->where('name', 'like', 'Torneo de Verano%')->first();
        $player = User::where('email', 'jugador1@example.com')->first();
        $this->actingAs($owner);
        foreach (['/c/padelissimo/admin', '/c/padelissimo/admin/reservas', '/c/padelissimo/admin/reservas?fecha='.today()->subDays(3)->toDateString(),
            '/c/padelissimo/admin/reservas/lista', '/c/padelissimo/admin/caja', '/c/padelissimo/admin/jugadores', "/c/padelissimo/admin/jugadores/{$player->id}",
            '/c/padelissimo/admin/torneos', "/c/padelissimo/admin/torneos/{$t->slug}", '/c/padelissimo/admin/canchas', '/c/padelissimo/admin/profesores',
            '/c/padelissimo/admin/sanciones', '/c/padelissimo/admin/reportes', '/c/padelissimo/admin/finanzas', '/c/padelissimo/admin/finanzas?desde=2026-01-01&hasta='.today()->toDateString(), '/c/padelissimo/admin/club', '/c/padelissimo/admin/auditoria', '/c/padelissimo/admin/perfiles', '/c/padelissimo/admin/productos',
            '/c/padelissimo/mi-cuenta', '/inicio'] as $url) {
            $r = $this->get($url);
            $this->assertTrue($r->isSuccessful() || $r->isRedirect(), "$url → {$r->status()}");
        }
        $this->getJson('/c/padelissimo/admin/jugadores/buscar?q=Seb')->assertOk()->assertJsonFragment(['name' => 'Sebastián Pérez']);
        $this->get('/c/padelissimo/admin/reportes/exportar')->assertOk();
    }

    public function test_permisos_por_rol(): void
    {
        $reception = User::where('email', 'recepcion@padelissimo.cl')->first();
        $this->actingAs($reception)->get('/c/padelissimo/admin/reservas')->assertOk();
        $this->actingAs($reception)->get('/c/padelissimo/admin/reportes')->assertForbidden();
        $this->actingAs($reception)->get('/c/padelissimo/admin/finanzas')->assertForbidden();

        $player = User::where('email', 'jugador1@example.com')->first();
        $this->actingAs($player)->get('/c/padelissimo/admin')->assertForbidden();
        $this->actingAs($player)->get('/c/padelissimo/mi-cuenta')->assertOk();

        // El dueño de un club no entra al panel de otro
        $other = User::where('email', 'demo@padelea.cl')->first();
        $this->actingAs($other)->get('/c/padelissimo/admin')->assertForbidden();

        $coach = User::where('email', 'profe1@padelissimo.cl')->first();
        $this->actingAs($coach)->get('/c/padelissimo/mi-cuenta')->assertOk();
    }

    public function test_roles_del_dueno_y_encargado(): void
    {
        $club = Club::where('slug', 'padelissimo')->first();
        $owner = User::where('email', 'dueno@padelissimo.cl')->first();
        $admin = User::where('email', 'encargado@padelissimo.cl')->first();
        $this->assertTrue($owner->isOwner($club));
        $this->assertTrue($owner->isClubAdmin($club));
        $this->assertFalse($admin->isOwner($club));
        $this->assertTrue($admin->isClubAdmin($club));
        $this->actingAs($owner)->get('/c/padelissimo/admin/caja')->assertInertia(fn ($p) => $p->where('can_confirm', true)->has('expense_categories.0.value'));
    }

    public function test_plataforma_solo_para_superadmin(): void
    {
        $super = User::where('email', 'admin@padelea.cl')->first();
        $this->actingAs($super)->get('/plataforma')->assertOk();
        $this->actingAs($super)->get('/plataforma/clubes/nuevo')->assertOk();
        $club = Club::where('slug', 'padelissimo')->first();
        $this->actingAs($super)->get("/plataforma/clubes/{$club->id}")->assertOk();

        $owner = User::where('email', 'dueno@padelissimo.cl')->first();
        $this->actingAs($owner)->get('/plataforma')->assertForbidden();
    }

    public function test_jugador_reserva_en_linea(): void
    {
        $player = User::where('email', 'jugador20@example.com')->first();
        $date = today()->addDays(3);
        $this->actingAs($player)->get('/c/padelissimo/reservar?fecha='.$date->toDateString())->assertOk();
        $court = Court::withoutGlobalScopes()->where('name', 'Cancha 3')->first();
        // Busca un horario libre en la cancha 3
        foreach (['08:00', '09:30', '11:00', '12:30', '14:00', '15:30'] as $time) {
            $r = $this->actingAs($player)->post('/c/padelissimo/reservar', ['court_id' => $court->id, 'date' => $date->toDateString(), 'time' => $time, 'minutes' => 90]);
            if ($r->isRedirect() && str_contains($r->headers->get('Location'), 'mi-cuenta')) {
                $this->assertDatabaseHas('reservations', ['user_id' => $player->id, 'court_id' => $court->id]);

                return;
            }
        }
        $this->fail('No se pudo reservar ningún horario: '.session('error'));
    }
}
