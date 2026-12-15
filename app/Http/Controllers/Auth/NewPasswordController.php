<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Notifications\PasswordChangedNotification;
use App\Services\InvitationService;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class NewPasswordController extends Controller
{
    /**
     * Show the password reset page.
     */
    public function create(Request $request): Response|RedirectResponse
    {
        // El enlace es para la cuenta de ese correo. Con la misma cuenta abierta, la clave se cambia en «Mi cuenta»;
        // con otra cuenta abierta (un computador compartido) se cierra esa sesión para no mezclar las dos.
        if ($user = $request->user()) {
            if ($user->email && strcasecmp($user->email, (string) $request->query('email')) === 0) {
                return to_route('password.edit')->with('success', 'Ya tienes la sesión iniciada: cambia tu clave aquí.');
            }
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return Inertia::render('auth/reset-password', [
            'email' => $request->email,
            'token' => $request->route('token'),
            'invitation' => $request->boolean('invitacion'),
        ]);
    }

    /**
     * Handle an incoming new password request.
     *
     * @throws ValidationException
     */
    public function store(Request $request): RedirectResponse
    {
        $request->validate([
            'token' => 'required',
            'email' => 'required|email',
            'password' => ['required', 'confirmed', Rules\Password::defaults()],
        ]);

        // Here we will attempt to reset the user's password. If it is successful we
        // will update the password on an actual user model and persist it to the
        // database. Otherwise we will parse the error and return the response.
        // Las invitaciones usan su propio broker (el enlace dura una semana).
        $invitation = $request->boolean('invitation');
        $status = Password::broker($invitation ? InvitationService::BROKER : null)->reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function ($user) use ($request, $invitation) {
                $user->forceFill([
                    'password' => Hash::make($request->password),
                    'email_verified_at' => $user->email_verified_at ?? now(),
                    'remember_token' => Str::random(60),
                ])->save();

                event(new PasswordReset($user));
                // En una invitación el usuario recién crea su clave: no corresponde el aviso de cambio.
                if (! $invitation) {
                    rescue(fn () => $user->notify(new PasswordChangedNotification(now()->format('d/m/Y \\a \\l\\a\\s H:i'), $request->ip())), report: true);
                }
            }
        );

        // If the password was successfully reset, we will redirect the user back to
        // the application's home authenticated view. If there is an error we can
        // redirect them back to where they came from with their error message.
        if ($status == Password::PasswordReset) {
            return to_route('login')->with('status', $invitation ? 'Tu clave quedó creada. Ya puedes iniciar sesión.' : __($status));
        }

        throw ValidationException::withMessages([
            'email' => [match ($status) {
                Password::InvalidToken => $invitation
                    ? 'El enlace de invitación venció o ya se usó. Pide al club que te lo reenvíe, o usa «¿Olvidaste tu clave?» en la pantalla de ingreso para recibir uno nuevo.'
                    : 'El enlace venció o ya se usó. Pide uno nuevo con «¿Olvidaste tu clave?» en la pantalla de ingreso.',
                Password::InvalidUser => 'No encontramos una cuenta con ese correo. Revisa que sea el mismo al que llegó el enlace.',
                default => __($status),
            }],
        ]);
    }
}
