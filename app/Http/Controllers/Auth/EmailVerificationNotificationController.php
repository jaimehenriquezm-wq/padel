<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class EmailVerificationNotificationController extends Controller
{
    /**
     * Send a new email verification notification.
     */
    public function store(Request $request): RedirectResponse
    {
        if ($request->user()->hasVerifiedEmail()) {
            return redirect()->intended(route('dashboard', absolute: false));
        }

        $sent = rescue(function () use ($request) {
            $request->user()->sendEmailVerificationNotification();

            return true;
        }, false, report: true);

        if (! $sent) {
            return back()->with('error', 'No pudimos enviar el correo en este momento. Inténtalo de nuevo en unos minutos.');
        }

        return back()->with('status', 'verification-link-sent');
    }
}
