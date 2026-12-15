<?php

namespace Tests\Feature;

use App\Enums\Permission;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\ClubProfile;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\ProfileService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class ProfileTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected ProfileService $profiles;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->profiles = app(ProfileService::class);
    }

    protected function member(array $roles): User
    {
        $u = User::create(['name' => 'Persona '.uniqid(), 'email' => uniqid().'@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $u, $roles);

        return $u;
    }

    protected function url(string $path = ''): string
    {
        return "/c/{$this->club->slug}/admin{$path}";
    }

    public function test_el_club_nace_con_los_perfiles_base_y_mantienen_el_acceso_de_siempre(): void
    {
        $keys = ClubProfile::withoutGlobalScopes()->where('club_id', $this->club->id)->pluck('key')->all();
        $this->assertEqualsCanonicalizing(['dueno', 'admin', 'recepcion', 'organizador'], $keys);

        $reception = $this->member([Role::Reception->value]);
        $this->actingAs($reception)->get($this->url('/reservas'))->assertOk();
        $this->actingAs($reception)->get($this->url('/caja'))->assertOk();
        $this->actingAs($reception)->get($this->url('/finanzas'))->assertForbidden();
        $this->actingAs($reception)->get($this->url('/perfiles'))->assertForbidden();

        $organizer = $this->member([Role::Organizer->value]);
        $this->actingAs($organizer)->get($this->url('/torneos'))->assertOk();
        $this->actingAs($organizer)->get($this->url('/caja'))->assertForbidden();

        $this->actingAs($this->owner)->get($this->url('/perfiles'))->assertOk();
        $this->assertTrue($this->owner->hasPermission(Permission::ProfilesManage, $this->club));

        $player = $this->member([Role::Player->value]);
        $this->assertFalse($player->isStaff($this->club));
        $this->actingAs($player)->get($this->url())->assertForbidden();
    }

    public function test_un_perfil_a_medida_da_y_quita_acceso(): void
    {
        $profile = $this->profiles->save($this->club, [
            'name' => 'Cajero de fin de semana',
            'permissions' => [Permission::CashRegister->value, Permission::SalesCreate->value],
        ], $this->owner);

        // «Abrir y cerrar caja» exige «Ver caja»: se agrega solo.
        $this->assertContains(Permission::CashView->value, $profile->permissions);

        $cashier = $this->member([Role::Player->value, $profile->key]);
        $this->assertTrue($cashier->isStaff($this->club));
        $this->actingAs($cashier)->get($this->url())->assertOk();
        $this->actingAs($cashier)->get($this->url('/caja'))->assertOk();
        $this->actingAs($cashier)->get($this->url('/reservas'))->assertForbidden();
        $this->actingAs($cashier)->get($this->url('/jugadores'))->assertForbidden();
        $this->actingAs($cashier)->post($this->url('/gastos'), ['category' => 'other', 'amount' => 1000, 'description' => 'x'])->assertForbidden();

        // Al quitarle los permisos de caja, pierde el acceso en la siguiente petición.
        // (Ventas y gastos se registran desde la caja: exigen «Ver caja», así que también salen.)
        $this->profiles->save($this->club, ['name' => $profile->name, 'permissions' => [Permission::MembersView->value]], $this->owner, $profile);
        $this->profiles->forget();
        $this->actingAs($cashier->fresh())->get($this->url('/caja'))->assertForbidden();
    }

    public function test_nadie_otorga_permisos_que_no_tiene(): void
    {
        $admin = $this->member([Role::Admin->value]);
        $this->assertFalse($admin->hasPermission(Permission::ProfilesManage, $this->club));

        // El encargado no administra perfiles…
        $this->actingAs($admin)->post($this->url('/perfiles'), ['name' => 'X', 'permissions' => []])->assertForbidden();

        // …y aunque lo tuviera, no puede dar lo que no tiene.
        $this->expectException(BusinessRuleException::class);
        $this->profiles->save($this->club, ['name' => 'Súper', 'permissions' => [Permission::CashConfirmHandovers->value]], $admin);
    }

    public function test_asignar_perfiles_respeta_la_jerarquia(): void
    {
        $admin = $this->member([Role::Admin->value]);
        $reception = $this->member([Role::Reception->value]);
        $player = $this->member([Role::Player->value]);

        // El encargado puede asignar recepción (subconjunto de sus permisos)…
        $this->actingAs($admin)->put($this->url("/jugadores/{$player->id}"), ['name' => $player->name, 'roles' => ['jugador', 'recepcion']])
            ->assertSessionHasNoErrors();
        $this->assertContains('recepcion', $player->membershipIn($this->club)->fresh()->roles);

        // …pero no puede convertir a nadie en dueño.
        $this->actingAs($admin)->put($this->url("/jugadores/{$player->id}"), ['name' => $player->name, 'roles' => ['jugador', 'dueno']])
            ->assertSessionHas('error');
        $this->assertNotContains('dueno', $player->membershipIn($this->club)->fresh()->roles);

        // Recepción edita fichas, pero no asigna perfiles de personal.
        $this->actingAs($reception)->put($this->url("/jugadores/{$player->id}"), ['name' => $player->name, 'roles' => ['jugador', 'admin']])
            ->assertSessionHas('error');
        $this->assertNotContains('admin', $player->membershipIn($this->club)->fresh()->roles);

        $this->assertTrue(AuditLog::where('action', 'member.profiles')->exists());
    }

    public function test_el_club_nunca_queda_sin_duenio(): void
    {
        $this->actingAs($this->owner)->put($this->url("/jugadores/{$this->owner->id}"), ['name' => $this->owner->name, 'roles' => ['admin']])
            ->assertSessionHas('error');
        $this->assertContains('dueno', $this->owner->membershipIn($this->club)->fresh()->roles);

        $locked = ClubProfile::withoutGlobalScopes()->where('club_id', $this->club->id)->where('key', 'dueno')->first();
        $this->expectException(BusinessRuleException::class);
        $this->profiles->save($this->club, ['name' => 'Dueño', 'permissions' => []], $this->owner, $locked);
    }

    public function test_perfiles_base_no_se_borran_y_los_usados_tampoco(): void
    {
        $base = ClubProfile::withoutGlobalScopes()->where('club_id', $this->club->id)->where('key', 'recepcion')->first();
        $this->actingAs($this->owner)->delete($this->url("/perfiles/{$base->id}"))->assertSessionHas('error');

        $custom = $this->profiles->save($this->club, ['name' => 'Mantención', 'permissions' => [Permission::CourtsManage->value]], $this->owner);
        $worker = $this->member([$custom->key]);
        $this->actingAs($this->owner)->delete($this->url("/perfiles/{$custom->id}"))->assertSessionHas('error');

        $worker->membershipIn($this->club)->update(['roles' => ['jugador']]);
        $this->actingAs($this->owner)->delete($this->url("/perfiles/{$custom->id}"))->assertSessionHas('success');
        $this->assertModelMissing($custom);
        $this->assertTrue(AuditLog::where('action', 'profile.deleted')->exists());

        // Nombres únicos dentro del club
        $this->expectException(BusinessRuleException::class);
        $this->profiles->save($this->club, ['name' => 'recepción', 'permissions' => []], $this->owner);
    }
}
