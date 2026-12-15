<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\ProfileUpdateRequest;
use App\Services\AccountDeletionService;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ProfileController extends Controller
{
    /**
     * Show the user's profile settings page.
     */
    public function edit(Request $request): Response
    {
        return Inertia::render('settings/profile', [
            'mustVerifyEmail' => $request->user() instanceof MustVerifyEmail,
            'status' => $request->session()->get('status'),
            // Si la cuenta no se puede eliminar sola, la página lo explica en vez de ofrecer el botón.
            'deletion_blocked' => app(AccountDeletionService::class)->blockReason($request->user()),
        ]);
    }

    /**
     * Update the user's profile settings.
     */
    public function update(ProfileUpdateRequest $request): RedirectResponse
    {
        $request->user()->fill($request->validated());

        $emailChanged = $request->user()->isDirty('email');
        if ($emailChanged) {
            $request->user()->email_verified_at = null;
        }

        $request->user()->save();
        if ($emailChanged) {
            rescue(fn () => $request->user()->sendEmailVerificationNotification(), report: true);
        }

        return to_route('profile.edit')->with('success', $emailChanged ? 'Datos guardados. Te enviamos un correo para confirmar tu nueva dirección.' : 'Datos guardados.');
    }

    /**
     * Delete the user's account.
     */
    public function destroy(Request $request, AccountDeletionService $deletion): RedirectResponse
    {
        $request->validate([
            'password' => ['required', 'current_password'],
        ]);

        $user = $request->user();
        if ($reason = $deletion->blockReason($user)) {
            throw ValidationException::withMessages(['password' => $reason]);
        }

        Auth::logout();

        // Se anonimiza (no se borra la fila): ver AccountDeletionService.
        $deletion->delete($user);

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect('/')->with('success', 'Tu cuenta quedó eliminada.');
    }
}
