<?php

namespace Tests\Feature;

use App\Enums\ClubStatus;
use App\Enums\Permission;
use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Reservation;
use App\Models\Sanction;
use App\Models\User;
use App\Services\AccountDeletionService;
use App\Services\ClubSetupService;
use App\Services\ProfileService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Cuentas, personal y accesos: lo que el personal de un club puede (y no puede) hacer con la cuenta de otra persona. */
class AccountSecurityTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
    }

    protected function member(array $roles, ?Club $club = null, array $attrs = []): User
    {
        $u = User::create($attrs + ['name' => 'Persona '.uniqid(), 'email' => uniqid().'@example.com']);
        app(ClubSetupService::class)->addMember($club ?? $this->club, $u, $roles);

        return $u;
    }

    protected function url(string $path = ''): string
    {
        return "/c/{$this->club->slug}/admin{$path}";
    }

    protected function otherClub(): Club
    {
        return app(ClubSetupService::class)->create(['name' => 'Otro Club', 'city' => 'Santiago'],
            ['name' => 'Dueño Otro', 'email' => 'otro@example.com', 'password' => 'secret123']);
    }

    // ── 1. Datos personales e invitaciones ─────────────────────────────

    public function test_recepcion_no_cambia_el_correo_del_duenio_de_otro_club_ni_lo_invita(): void
    {
        Notification::fake();
        $this->otherClub();
        $other = User::where('email', 'otro@example.com')->first();
        $other->forceFill(['last_login_at' => now()])->save();
        app(ClubSetupService::class)->addMember($this->club, $other, [Role::Player->value]);
        $reception = $this->member([Role::Reception->value]);

        $this->actingAs($reception)->put($this->url("/jugadores/{$other->id}"), [
            'name' => 'Hackeado', 'email' => 'atacante@example.com', 'phone' => '+56900000000', 'roles' => ['jugador'],
        ])->assertSessionHasNoErrors();
        $other->refresh();
        $this->assertSame('otro@example.com', $other->email);
        $this->assertSame('Dueño Otro', $other->name);

        $this->actingAs($reception)->post($this->url("/jugadores/{$other->id}/invitar"))->assertSessionHas('error');
        Notification::assertNothingSent();
    }

    public function test_recepcion_edita_datos_de_un_jugador_solo_de_este_club(): void
    {
        $reception = $this->member([Role::Reception->value]);
        $player = $this->player();
        $player->forceFill(['email_verified_at' => null])->save();

        $this->actingAs($reception)->put($this->url("/jugadores/{$player->id}"), [
            'name' => 'Nombre Corregido', 'email' => 'nuevo@example.com', 'roles' => ['jugador'],
        ])->assertSessionHasNoErrors();
        $player->refresh();
        $this->assertSame('Nombre Corregido', $player->name);
        $this->assertSame('nuevo@example.com', $player->email);
        $this->assertNull($player->email_verified_at);
        $this->assertTrue(AuditLog::where('action', 'member.email_changed')->exists());

        // El correo nunca se borra.
        $this->actingAs($reception)->put($this->url("/jugadores/{$player->id}"), ['name' => 'Nombre Corregido', 'email' => '', 'roles' => ['jugador']])
            ->assertSessionHasErrors('email');
        $this->assertSame('nuevo@example.com', $player->fresh()->email);
    }

    public function test_el_correo_de_quien_ya_usa_su_cuenta_no_se_cambia(): void
    {
        $reception = $this->member([Role::Reception->value]);
        $player = $this->player();
        $player->forceFill(['last_login_at' => now()])->save();
        $email = $player->email;

        $this->actingAs($reception)->put($this->url("/jugadores/{$player->id}"), ['name' => $player->name, 'email' => 'otro@correo.cl', 'roles' => ['jugador']]);
        $this->assertSame($email, $player->fresh()->email);
        $this->actingAs($reception)->post($this->url("/jugadores/{$player->id}/invitar"))->assertSessionHas('error');
    }

    public function test_alta_con_cuenta_existente_no_revela_sus_datos(): void
    {
        $this->otherClub();
        $reception = $this->member([Role::Reception->value]);

        $this->actingAs($reception)->postJson($this->url('/jugadores'), ['name' => 'X', 'email' => 'otro@example.com'])
            ->assertOk()->assertJson(['name' => 'Dueño Otro', 'email' => null, 'phone' => null, 'existing' => true]);
        $this->assertNotNull(User::where('email', 'otro@example.com')->first()->membershipIn($this->club));
        $this->assertTrue(AuditLog::where('action', 'member.created')->exists());
    }

    // ── 2. Desactivar personal ─────────────────────────────────────────

    public function test_recepcion_no_desactiva_al_duenio_y_nadie_desactiva_al_ultimo(): void
    {
        $reception = $this->member([Role::Reception->value]);
        $this->actingAs($reception)->put($this->url("/jugadores/{$this->owner->id}"), ['name' => $this->owner->name, 'roles' => ['dueno'], 'active' => false])
            ->assertSessionHas('error');
        $this->assertTrue($this->owner->membershipIn($this->club)->fresh()->active);

        // Otro dueño tampoco puede dejar al club sin dueños activos.
        $second = $this->member([Role::Owner->value]);
        $this->actingAs($second)->put($this->url("/jugadores/{$this->owner->id}"), ['name' => $this->owner->name, 'roles' => ['dueno'], 'active' => false])
            ->assertSessionHasNoErrors()->assertSessionMissing('error');
        $this->assertFalse($this->owner->membershipIn($this->club)->fresh()->active);
        app(ProfileService::class)->forget();

        $admin = $this->member([Role::Admin->value]);
        $this->actingAs($admin)->put($this->url("/jugadores/{$second->id}"), ['name' => $second->name, 'roles' => ['dueno'], 'active' => false])
            ->assertSessionHas('error');
        $this->assertTrue($second->membershipIn($this->club)->fresh()->active);
        $this->assertTrue(AuditLog::where('action', 'member.deactivated')->exists());
    }

    public function test_recepcion_desactiva_a_un_jugador(): void
    {
        $reception = $this->member([Role::Reception->value]);
        $player = $this->player();
        $this->actingAs($reception)->put($this->url("/jugadores/{$player->id}"), ['name' => $player->name, 'roles' => ['jugador'], 'active' => false])
            ->assertSessionHasNoErrors()->assertSessionMissing('error');
        $player->forgetMembershipCache();
        $this->assertTrue($player->isBlockedIn($this->club));
    }

    // ── 3. Eliminar cuenta ─────────────────────────────────────────────

    public function test_el_personal_no_puede_eliminar_su_cuenta(): void
    {
        $this->owner->update(['password' => 'secret123']);
        $this->actingAs($this->owner)->delete('/settings/profile', ['password' => 'secret123'])->assertSessionHasErrors('password');
        $this->assertSame('duena@example.com', $this->owner->fresh()->email);
        $this->actingAs($this->owner)->get('/settings/profile')->assertInertia(fn ($p) => $p->whereType('deletion_blocked', 'string'));
    }

    public function test_un_jugador_con_sanciones_no_puede_eliminar_su_cuenta(): void
    {
        $player = $this->player();
        $player->update(['password' => 'secret123']);
        Sanction::create(['club_id' => $this->club->id, 'user_id' => $player->id, 'type' => 'warning', 'scope' => 'all', 'reason' => 'other', 'starts_at' => now()]);
        $this->assertNotNull(app(AccountDeletionService::class)->blockReason($player));
        $this->actingAs($player)->delete('/settings/profile', ['password' => 'secret123'])->assertSessionHasErrors('password');
        $this->assertTrue(Sanction::where('user_id', $player->id)->exists());
    }

    public function test_un_jugador_sin_historial_queda_anonimizado(): void
    {
        $player = $this->player();
        $player->update(['password' => 'secret123', 'phone' => '+56911112222']);
        $this->actingAs($player)->delete('/settings/profile', ['password' => 'secret123'])->assertRedirect('/');
        $this->assertGuest();
        $player->refresh();
        $this->assertSame(AccountDeletionService::ANONYMOUS_NAME, $player->name);
        $this->assertNull($player->email);
        $this->assertNull($player->phone);
        $this->assertNull($player->password);
        $this->assertNull($player->membershipIn($this->club));
    }

    // ── 6 y 7. Destino al entrar ───────────────────────────────────────

    public function test_club_suspendido_no_es_destino_y_muestra_un_mensaje(): void
    {
        $this->club->update(['status' => ClubStatus::Suspended]);
        $this->assertCount(0, $this->owner->fresh()->staffClubs());
        $this->actingAs($this->owner)->get('/inicio')->assertRedirect(route('home'))->assertSessionHas('error');

        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin")->assertForbidden()->assertSee('suspendido');
        auth()->logout();
        $this->get("/c/{$this->club->slug}")->assertForbidden()->assertSee('no está disponible');
    }

    public function test_al_entrar_prefiere_el_club_desde_el_que_ingreso(): void
    {
        $other = $this->otherClub();
        $player = $this->member([Role::Player->value], $other);
        app(ClubSetupService::class)->addMember($this->club, $player, [Role::Player->value]);
        $player->update(['password' => 'secret123']);

        $this->get('/login?club='.$this->club->slug)->assertOk();
        $this->post('/login', ['email' => $player->email, 'password' => 'secret123'])
            ->assertRedirect(route('club.account', ['club' => $this->club->slug]));
        $this->assertNotNull($player->fresh()->last_login_at);
        auth()->logout();

        $this->get('/login?club='.$other->slug)->assertOk();
        $this->post('/login', ['email' => $player->email, 'password' => 'secret123'])
            ->assertRedirect(route('club.account', ['club' => $other->slug]));
    }

    public function test_ficha_inactiva_no_es_destino(): void
    {
        $other = $this->otherClub();
        $player = $this->member([Role::Player->value], $other);
        app(ClubSetupService::class)->addMember($this->club, $player, [Role::Player->value], ['active' => false]);

        $this->actingAs($player)->get('/inicio?club='.$this->club->slug)->assertRedirect(route('club.account', ['club' => $other->slug]));
    }

    public function test_sin_club_la_portada_ofrece_elegir_uno(): void
    {
        $user = User::create(['name' => 'Sin Club', 'email' => 'sinclub@example.com']);
        $this->actingAs($user)->get('/inicio')->assertRedirect(route('home'));
        $this->actingAs($user)->get('/')->assertInertia(fn ($p) => $p->component('welcome')->where('has_panel', false));
        $this->actingAs($this->owner)->get('/')->assertInertia(fn ($p) => $p->where('has_panel', true));
    }

    public function test_al_salir_desde_un_club_vuelve_a_ese_club(): void
    {
        $this->actingAs($this->owner)->post('/logout', [], ['referer' => url("/c/{$this->club->slug}/mi-cuenta")])
            ->assertRedirect(route('club.home', ['club' => $this->club->slug]));
    }

    public function test_jugador_desactivado_no_reserva_en_linea(): void
    {
        $player = $this->player('Desactivado');
        $player->forceFill(['email_verified_at' => now()])->save();
        $player->membershipIn($this->club)->update(['active' => false]);
        $this->assertTrue($player->fresh()->isBlockedIn($this->club));

        $this->actingAs($player)->post("/c/{$this->club->slug}/reservar", [
            'court_id' => $this->courts[0]->id, 'date' => now()->addDay()->toDateString(), 'time' => '10:00', 'minutes' => 90,
        ])->assertSessionHas('error', fn ($m) => str_contains($m, 'desactivada'));
        $this->assertSame(0, Reservation::where('user_id', $player->id)->count());
    }

    public function test_recepcion_ve_los_torneos_para_cobrar_inscripciones(): void
    {
        $this->assertContains(Permission::TournamentsView, ProfileService::systemProfiles()['recepcion']['permissions']);
    }
}
