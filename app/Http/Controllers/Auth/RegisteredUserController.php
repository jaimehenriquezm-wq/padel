<?php

namespace App\Http\Controllers\Auth;

use App\Enums\ClubStatus;
use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Controllers\HomeController;
use App\Models\Club;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\PlayerCategoryService;
use App\Support\CurrentClub;
use App\Support\PlayerCategory;
use App\Support\ReturnTo;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class RegisteredUserController extends Controller
{
    /**
     * Show the registration page.
     */
    public function create(Request $request): Response
    {
        ReturnTo::remember($request);
        // El club (marca, enlaces) llega a la página como la prop compartida «club».
        if ($club = Club::forAuthPage($request)) {
            app(CurrentClub::class)->set($club);
        }
        $club ? $request->session()->put(HomeController::AUTH_CLUB, $club->slug) : $request->session()->forget(HomeController::AUTH_CLUB);

        return Inertia::render('auth/register', [
            'volver' => ReturnTo::safePath($request->query('volver')),
            // El club puede pedir la categoría de juego al crear la cuenta (ajuste «ask_player_category»).
            'require_phone' => ! $club || $club->setting('require_phone'),
            'ask_category' => (bool) $club?->setting('ask_player_category'),
            'category_options' => PlayerCategory::options($club),
            'category_groups' => PlayerCategory::groups($club),
            // Desde la portada de Padelea (sin club): el jugador elige su club, para quedar en su lista de jugadores.
            'clubs' => $club ? [] : Club::query()->where('status', '!=', ClubStatus::Suspended->value)->orderBy('name')->get()
                ->map(fn (Club $c) => ['slug' => $c->slug, 'name' => $c->name, 'ask_category' => (bool) $c->setting('ask_player_category'),
                    'require_phone' => (bool) $c->setting('require_phone'),
                    'category_groups' => PlayerCategory::groups($c)])->all(),
        ]);
    }

    /**
     * Handle an incoming registration request.
     *
     * @throws ValidationException
     */
    public function store(Request $request): RedirectResponse
    {
        $club = $request->club ? Club::where('slug', $request->club)->first() : null;
        $needsPhone = ! $club || $club->setting('require_phone');
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|lowercase|email|max:255|unique:'.User::class,
            'phone' => [$needsPhone ? 'required' : 'nullable', 'string', 'max:30', function ($attribute, $value, $fail) {
                if (! User::validPhone($value)) {
                    $fail('Escribe un teléfono válido, por ejemplo +56 9 1234 5678.');
                }
            }],
            'password' => ['required', 'confirmed', Rules\Password::defaults()],
            'club' => ['nullable', 'string'],
            // Se valida contra las categorías del club elegido al declararla (PlayerCategoryService::declare).
            'category' => ['nullable', 'string', 'max:20'],
        ]);

        $user = User::create([
            'name' => $request->name,
            'email' => $request->email,
            'phone' => $request->phone ?: null,
            'password' => Hash::make($request->password),
        ]);

        // Registrado desde el sitio de un club: queda como jugador de ese club.
        if ($request->club && $club = Club::where('slug', $request->club)->where('status', '!=', ClubStatus::Suspended->value)->first()) {
            app(ClubSetupService::class)->addMember($club, $user, [Role::Player->value]);
            if ($club->setting('ask_player_category')) {
                app(PlayerCategoryService::class)->declare($club, $user, $request->input('category'));
            }
        }

        // Envía el correo para confirmar la dirección; si el correo falla, la cuenta igual queda creada.
        $sent = rescue(function () use ($user) {
            event(new Registered($user));

            return true;
        }, false, report: true);

        Auth::login($user);
        $user->forceFill(['last_login_at' => now()])->saveQuietly();

        return redirect()->intended(route('dashboard', absolute: false))
            ->with('success', $sent
                ? 'Tu cuenta quedó creada. Te enviamos un correo para confirmar tu dirección.'
                : 'Tu cuenta quedó creada. No pudimos enviarte el correo de confirmación; pídelo de nuevo desde «Mi cuenta».');
    }
}
