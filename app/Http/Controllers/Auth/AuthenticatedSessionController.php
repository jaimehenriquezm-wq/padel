<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Controllers\HomeController;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\Club;
use App\Support\CurrentClub;
use App\Support\ReturnTo;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

class AuthenticatedSessionController extends Controller
{
    /**
     * Show the login page.
     */
    public function create(Request $request): Response
    {
        ReturnTo::remember($request);
        // El club (marca, enlaces) llega a la página como la prop compartida «club».
        if ($club = Club::forAuthPage($request)) {
            app(CurrentClub::class)->set($club);
        }
        // Al entrar se prefiere este club (el formulario no reenvía ?club=).
        $club ? $request->session()->put(HomeController::AUTH_CLUB, $club->slug) : $request->session()->forget(HomeController::AUTH_CLUB);

        return Inertia::render('auth/login', [
            'volver' => ReturnTo::safePath($request->query('volver')),
            'canResetPassword' => Route::has('password.request'),
            'status' => $request->session()->get('status'),
        ]);
    }

    /**
     * Handle an incoming authentication request.
     */
    public function store(LoginRequest $request, HomeController $home): SymfonyResponse
    {
        $request->authenticate();

        $request->session()->regenerate();
        $user = $request->user();
        $user->forceFill(['last_login_at' => now()])->saveQuietly();

        // Destino directo (sin pasar por /inicio): con subdominios suele estar en otro host y Inertia necesita saberlo.
        $url = $request->session()->pull('url.intended')
            ?: $home->destination($user, Club::forAuthPage($request) ?? $home->clubFromSession($request));

        return $home->away($request, $url);
    }

    /**
     * Destroy an authenticated session.
     */
    public function destroy(Request $request, HomeController $home): SymfonyResponse
    {
        $club = $this->clubOf($request);

        Auth::guard('web')->logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        // Quien sale desde el sitio de un club vuelve a la portada de ese club, no a la de Padelea.
        return $home->away($request, $club ? route('club.home', ['club' => $club->slug]) : url('/'));
    }

    /** Club desde el que se cerró la sesión: el del subdominio o ?club=, o el de la página anterior (/c/{club}/…). */
    protected function clubOf(Request $request): ?Club
    {
        $club = Club::forAuthPage($request);
        if (! $club && ($referer = $request->headers->get('referer'))) {
            $sameHost = parse_url($referer, PHP_URL_HOST) === $request->getHost();
            if ($sameHost && preg_match('#^/c/([a-z0-9-]+)(/|$)#', (string) parse_url($referer, PHP_URL_PATH), $m)) {
                $club = Club::where('slug', $m[1])->first();
            }
        }

        return $club?->isOperational() ? $club : null;
    }
}
