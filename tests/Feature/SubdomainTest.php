<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\RouteCollection;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/**
 * Modo subdominio (PADELEA_DOMAIN con valor): cada club en {slug}.dominio.
 * Las rutas se registran al arrancar, así que se vuelven a registrar con el dominio fijado.
 */
class SubdomainTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    private const DOMAIN = 'padelea.test';

    /** El .env local deja el dominio vacío y se recarga en cada prueba: se fija en config y se rehacen las rutas. */
    public function createApplication()
    {
        $app = parent::createApplication();
        $app['config']->set('padelea.domain', self::DOMAIN);

        $router = $app['router'];
        $router->setRoutes(new RouteCollection);
        $router->middleware('web')->group(base_path('routes/web.php'));
        $router->getRoutes()->refreshNameLookups();
        $app['url']->setRoutes($router->getRoutes());

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
    }

    private function club(string $path = '/'): string
    {
        return 'http://'.$this->club->slug.'.'.self::DOMAIN.$path;
    }

    public function test_el_club_se_abre_en_su_subdominio(): void
    {
        $this->get($this->club())->assertOk()
            ->assertInertia(fn ($p) => $p->component('club/home')->where('club.slug', $this->club->slug));
        $this->get($this->club('/reservar'))->assertOk();
        $this->assertSame($this->club('/reservar'), route('club.booking', ['club' => $this->club->slug]));
    }

    public function test_la_portada_de_padelea_queda_en_el_dominio_raiz(): void
    {
        $this->get('http://'.self::DOMAIN.'/')->assertOk()->assertInertia(fn ($p) => $p->component('welcome'));
        $this->get('http://no-existe.'.self::DOMAIN.'/')->assertNotFound();
    }

    public function test_acceso_y_panel_funcionan_dentro_del_subdominio(): void
    {
        // En el dominio raíz el login es de Padelea (va primero: el club activo dura toda la prueba).
        $this->get('http://'.self::DOMAIN.'/login')->assertOk()->assertInertia(fn ($p) => $p->where('club', null));
        // El login y el registro reciben el club completo (marca y enlaces), por ?club= o por el subdominio.
        foreach (['/login', '/login?club='.$this->club->slug, '/register'] as $path) {
            $this->get($this->club($path))->assertOk()
                ->assertInertia(fn ($p) => $p->where('club.slug', $this->club->slug)->has('club.name'));
        }
        $this->actingAs($this->owner)->get($this->club('/admin'))->assertOk();
        $this->actingAs($this->owner)->get($this->club('/inicio'))->assertRedirect();
    }

    public function test_login_desde_el_dominio_raiz_navega_completo_al_club(): void
    {
        $this->owner->update(['password' => 'secret123']);
        // Inertia no puede seguir una redirección a otro host dentro del XHR: pide una navegación completa (409).
        $this->post('http://'.self::DOMAIN.'/login', ['email' => $this->owner->email, 'password' => 'secret123'], ['X-Inertia' => 'true'])
            ->assertStatus(409)->assertHeader('X-Inertia-Location', $this->club('/admin'));

        // Sin Inertia es una redirección normal.
        $this->get('http://'.self::DOMAIN.'/inicio')->assertRedirect($this->club('/admin'));
    }

    public function test_enlaces_antiguos_y_www_redirigen(): void
    {
        $this->get('http://'.self::DOMAIN.'/c/'.$this->club->slug.'/admin/reservas/lista?por_armar=1')
            ->assertRedirect($this->club('/admin/reservas/lista?por_armar=1'))->assertStatus(301);
        $this->get('http://www.'.self::DOMAIN.'/torneos?x=1')
            ->assertRedirect('http://'.self::DOMAIN.'/torneos?x=1');
    }

    public function test_el_slug_debe_servir_como_subdominio(): void
    {
        $admin = User::create(['name' => 'Admin', 'email' => 'admin@example.com']);
        $admin->forceFill(['is_superadmin' => true])->save();
        foreach (['Con_Guion', 'www', '-malo', 'mayúsculas'] as $slug) {
            $this->actingAs($admin)->post('http://'.self::DOMAIN.'/plataforma/clubes', ['name' => 'Club X', 'slug' => $slug])
                ->assertSessionHasErrors('slug');
        }
    }
}
