<?php

namespace Tests\Feature;

use App\Enums\ClubEdition;
use App\Enums\Role;
use App\Models\Club;
use App\Models\Court;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\ProfileService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Clubes externos «Solo torneos» que organiza un club Padelea. */
class PartnerClubTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
    }

    private function createPartner(array $data = [])
    {
        return $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/clubes-externos", [
            'name' => 'Club Los Andes', 'slug' => 'los-andes', 'city' => 'Los Andes', 'courts' => 4, ...$data,
        ]);
    }

    private function partner(): Club
    {
        $this->createPartner()->assertSessionHasNoErrors()->assertSessionMissing('error');

        return Club::where('slug', 'los-andes')->firstOrFail();
    }

    public function test_el_dueno_crea_un_club_externo_y_queda_como_su_dueno(): void
    {
        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/clubes-externos")->assertOk()
            ->assertInertia(fn ($p) => $p->component('admin/partner-clubs/index')->has('partners', 0)->where('club.can_partner', true));

        $partner = $this->partner();
        $this->assertSame(ClubEdition::Tournaments, $partner->edition);
        $this->assertSame($this->club->id, $partner->organizer_club_id);
        $this->assertFalse($partner->bookingOpen());
        $this->assertSame(4, Court::withoutGlobalScopes()->where('club_id', $partner->id)->count());
        $this->assertTrue($this->owner->fresh()->isOwner($partner));

        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/clubes-externos")
            ->assertInertia(fn ($p) => $p->has('partners', 1)->where('partners.0.slug', 'los-andes')->where('partners.0.courts', 4));
    }

    public function test_solo_el_dueno_de_un_club_completo_puede_crear_clubes_externos(): void
    {
        $reception = User::create(['name' => 'Recepción', 'email' => 'recepcion@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $reception, [Role::Reception->value]);
        $this->actingAs($reception)->get("/c/{$this->club->slug}/admin/clubes-externos")->assertForbidden();
        $this->actingAs($reception)->post("/c/{$this->club->slug}/admin/clubes-externos", ['name' => 'X', 'slug' => 'xx', 'courts' => 1])->assertForbidden();

        // Desde un club «Solo torneos» no se crean otros clubes.
        $partner = $this->partner();
        $this->actingAs($this->owner)->get("/c/{$partner->slug}/admin/clubes-externos")->assertForbidden();
    }

    public function test_valida_la_direccion_del_club_externo(): void
    {
        $this->createPartner(['slug' => 'www'])->assertSessionHasErrors('slug');
        $this->createPartner(['slug' => 'Con Espacios'])->assertSessionHasErrors('slug');
        $this->createPartner(['slug' => $this->club->slug])->assertSessionHas('error');
    }

    public function test_el_contacto_entra_como_encargado(): void
    {
        $this->createPartner(['contact_name' => 'Pedro Andes', 'contact_email' => 'pedro@andes.cl'])->assertSessionMissing('error');
        $pedro = User::where('email', 'pedro@andes.cl')->firstOrFail();
        $partner = Club::where('slug', 'los-andes')->first();
        $this->assertContains(Role::Admin->value, $pedro->membershipIn($partner)->roles);
        $this->assertNull($pedro->membershipIn($this->club));
    }

    public function test_un_club_solo_torneos_no_tiene_reservas_ni_caja(): void
    {
        $partner = $this->partner();
        $perms = app(ProfileService::class)->permissionsFor($this->owner->fresh(), $partner);
        $this->assertContains('tournaments.manage', $perms);
        $this->assertNotContains('reservations.manage', $perms);
        $this->assertNotContains('cash.view', $perms);
        $this->assertNotContains('products.manage', $perms);

        $base = "/c/{$partner->slug}";
        $this->actingAs($this->owner)->get("$base/admin")->assertOk()->assertInertia(fn ($p) => $p->component('admin/dashboard-tournaments')
            ->where('club.edition', 'tournaments')->where('club.online_booking', false)->where('club.organizer.slug', $this->club->slug));
        $this->actingAs($this->owner)->get("$base/admin/torneos")->assertOk();
        $this->actingAs($this->owner)->get("$base/admin/reservas")->assertForbidden();
        $this->actingAs($this->owner)->get("$base/admin/caja")->assertForbidden();
        $this->actingAs($this->owner)->get("$base/admin/productos")->assertForbidden();
        $this->get("$base/reservar")->assertRedirect(route('club.home', ['club' => $partner->slug]))->assertSessionHas('error', 'Este club no ofrece reservas en línea.');
        $this->get($base)->assertOk();

        // El club completo sigue con todo.
        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/reservas")->assertOk();
    }

    public function test_los_perfiles_del_club_solo_torneos_muestran_solo_sus_permisos(): void
    {
        $partner = $this->partner();
        $this->actingAs($this->owner)->get("/c/{$partner->slug}/admin/perfiles")->assertOk()
            ->assertInertia(function ($p) {
                $values = collect($p->toArray()['props']['catalog'])->flatMap(fn ($g) => collect($g['permissions'])->pluck('value'))->all();
                $this->assertContains('tournaments.manage', $values);
                $this->assertNotContains('reservations.manage', $values);
            });
    }

    public function test_el_organizador_publica_los_torneos_del_club_externo(): void
    {
        $partner = $this->partner();
        $this->actingAs($this->owner)->post("/c/{$partner->slug}/admin/torneos", [
            'name' => 'Abierto Los Andes', 'type' => 'americano', 'starts_on' => now()->addWeek()->toDateString(), 'is_public' => true, 'awards_ranking' => false,
        ])->assertSessionHasNoErrors();
        $t = Tournament::withoutGlobalScopes()->where('name', 'Abierto Los Andes')->firstOrFail();
        $this->assertSame($partner->id, $t->club_id);

        // Aparece en la página de torneos del club organizador, con enlace al club externo.
        $this->get("/c/{$this->club->slug}/torneos")->assertOk()
            ->assertInertia(fn ($p) => $p->has('groups.elsewhere', 1)->where('groups.elsewhere.0.name', 'Abierto Los Andes')
                ->where('groups.elsewhere.0.external.venue', 'Club Los Andes'));
        $this->get("/c/{$partner->slug}/torneos/{$t->slug}")->assertOk();
    }

    public function test_el_club_externo_encuentra_e_inscribe_jugadores_del_organizador(): void
    {
        $partner = $this->partner();
        $jugador = $this->player('Agustín');
        $companero = $this->player('Benjamín');
        $base = "/c/{$partner->slug}/admin";

        $this->actingAs($this->owner)->getJson("$base/jugadores/buscar?q=Agust")->assertOk()->assertJsonFragment(['id' => $jugador->id]);

        $this->actingAs($this->owner)->post("$base/torneos", ['name' => 'Copa Andes', 'type' => 'tournament', 'starts_on' => now()->addWeek()->toDateString(), 'is_public' => true])->assertSessionHasNoErrors();
        $t = Tournament::withoutGlobalScopes()->where('name', 'Copa Andes')->first();
        $this->actingAs($this->owner)->post("$base/torneos/{$t->slug}/categorias", ['name' => 'Cuarta', 'gender' => 'open', 'capacity' => 8, 'price' => 30000, 'format' => 'knockout'])->assertSessionHasNoErrors();
        $cat = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $t->id)->first();

        $this->actingAs($this->owner)->post("$base/categorias/{$cat->id}/inscripciones", [
            'player1_id' => $jugador->id, 'player2_id' => $companero->id, 'pay_amount' => 30000, 'pay_method' => 'transfer',
        ])->assertSessionHasNoErrors()->assertSessionMissing('error');

        $this->assertContains(Role::Player->value, $jugador->fresh()->membershipIn($partner)->roles);
        $reg = TournamentRegistration::withoutGlobalScopes()->where('tournament_category_id', $cat->id)->first();
        $this->assertSame(0, $reg->balance());
        // Desde el club organizador, en cambio, no aparecen los del club externo.
        $solo = User::create(['name' => 'Solo Andes', 'email' => 'solo@andes.cl']);
        app(ClubSetupService::class)->addMember($partner, $solo, [Role::Player->value]);
        $this->actingAs($this->owner)->getJson("/c/{$this->club->slug}/admin/jugadores/buscar?q=Solo")->assertJsonMissing(['id' => $solo->id]);
    }

    public function test_la_plataforma_puede_cambiar_la_modalidad(): void
    {
        $this->assertSame(ClubEdition::Full, $this->club->fresh()->edition);
        $admin = User::create(['name' => 'Super', 'email' => 'super@example.com']);
        $admin->forceFill(['is_superadmin' => true])->save();
        $this->actingAs($admin)->get('/plataforma')->assertOk()->assertInertia(fn ($p) => $p->where('clubs.0.edition', 'full'));
        $this->actingAs($admin)->get("/plataforma/clubes/{$this->club->id}")->assertOk()->assertInertia(fn ($p) => $p->has('editions', 2));

        $this->actingAs($admin)->put("/plataforma/clubes/{$this->club->id}", [
            'name' => $this->club->name, 'slug' => $this->club->slug, 'status' => 'active', 'edition' => 'tournaments', 'billing_cycle' => 'monthly',
        ])->assertSessionHasNoErrors();
        $this->assertSame(ClubEdition::Tournaments, $this->club->fresh()->edition);
        // El superadmin, dentro del club, también queda acotado a la modalidad.
        $this->assertNotContains('reservations.view', app(ProfileService::class)->permissionsFor($admin, $this->club->fresh()));
    }
}
