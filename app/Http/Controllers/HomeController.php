<?php

namespace App\Http\Controllers;

use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\User;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class HomeController extends Controller
{
    /** Clave de sesión con el club desde el que se abrió la pantalla de acceso (login o registro). */
    public const AUTH_CLUB = 'auth_club';

    /** Portada de Padelea: el club fundador destacado y la lista de clubes activos (el fundador primero). */
    public function index(Request $request)
    {
        $founding = config('padelea.founding_club');
        $card = fn (Club $c) => ['name' => $c->name, 'slug' => $c->slug, 'city' => $c->city, 'logo' => $c->logoUrl(), 'color' => $c->primary_color,
            'url' => route('club.home', ['club' => $c->slug]), 'founding' => $c->slug === $founding];
        $clubs = Club::query()->where('status', '!=', 'suspended')->orderBy('name')->get()
            ->sortBy(fn (Club $c) => $c->slug === $founding ? 0 : 1)->values();
        $user = $request->user();

        return Inertia::render('welcome', [
            'clubs' => $clubs->map($card),
            'founding' => ($c = $clubs->firstWhere('slug', $founding)) ? $card($c) : null,
            // Sin club (ni plataforma) «Ir a mi panel» no lleva a ninguna parte: la portada ofrece elegir uno.
            'has_panel' => $user && ($user->is_superadmin || $this->activeMemberships($user)->isNotEmpty()),
        ]);
    }

    /** Después de entrar, cada usuario va a su lugar: plataforma, gestión de su club o su cuenta. */
    public function dashboard(Request $request)
    {
        // Los avisos (cuenta creada, correo confirmado…) llegan a la página de destino, no a esta redirección.
        $request->session()->reflash();
        $preferred = Club::forAuthPage($request) ?? $this->clubFromSession($request);

        return $this->away($request, $this->destination($request->user(), $preferred));
    }

    /**
     * URL de destino al entrar. Primero el club desde el que se ingresó (si la persona es parte de él);
     * si no, el panel de un club propio, los clubes externos (que se gestionan desde otro club) al final; luego su cuenta de jugador.
     * Solo cuentan fichas activas de clubes operativos.
     */
    public function destination(User $user, ?Club $preferred = null): string
    {
        if ($user->is_superadmin) {
            return route('platform.clubs.index');
        }
        $memberships = $this->activeMemberships($user);
        $mine = $preferred ? $memberships->firstWhere('club_id', $preferred->id) : null;
        if ($mine) {
            return $user->isStaff($mine->club)
                ? route('admin.dashboard', ['club' => $mine->club->slug])
                : route('club.account', ['club' => $mine->club->slug]);
        }
        $ownFirst = fn (Club $c) => [$c->organizer_club_id ? 1 : 0, $c->name];
        if ($club = $user->staffClubs()->sortBy($ownFirst)->first()) {
            return route('admin.dashboard', ['club' => $club->slug]);
        }
        if ($club = $memberships->pluck('club')->sortBy($ownFirst)->first()) {
            return route('club.account', ['club' => $club->slug]);
        }

        // Solo pertenece a clubes suspendidos: se avisa en la portada en vez de mostrar un error.
        $suspended = ClubMembership::with('club')->where('user_id', $user->id)->where('active', true)->get()
            ->filter(fn (ClubMembership $m) => $m->club && ! $m->club->isOperational());
        if ($suspended->isNotEmpty()) {
            $staff = $suspended->contains(fn (ClubMembership $m) => array_diff($m->roles ?? [], ['jugador', 'profesor']));
            session()->flash('error', $staff
                ? "El club {$suspended->first()->club->name} está suspendido; contacta a Padelea para reactivarlo."
                : "{$suspended->first()->club->name} no está disponible por ahora.");
        }

        return route('home');
    }

    /**
     * Redirige; si el destino está en otro host (otro subdominio) y la petición es de Inertia, pide al navegador una
     * navegación completa: un XHR no puede seguir una redirección a otro origen.
     */
    public function away(Request $request, string $url): Response
    {
        $host = parse_url($url, PHP_URL_HOST);
        if ($request->header('X-Inertia') && $host && $host !== $request->getHost()) {
            return Inertia::location($url);
        }

        return redirect()->to($url);
    }

    public function clubFromSession(Request $request): ?Club
    {
        $slug = $request->session()->pull(self::AUTH_CLUB);

        return is_string($slug) ? Club::where('slug', $slug)->first() : null;
    }

    /** Fichas activas en clubes operativos, con su club. */
    protected function activeMemberships(User $user)
    {
        return ClubMembership::with('club')->where('user_id', $user->id)->where('active', true)->get()
            ->filter(fn (ClubMembership $m) => $m->club && $m->club->isOperational())->values();
    }
}
