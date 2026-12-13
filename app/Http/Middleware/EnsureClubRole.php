<?php

namespace App\Http\Middleware;

use App\Enums\Role;
use App\Support\CurrentClub;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Exige uno de los roles indicados en el club activo. Uso: club.role:admin,recepcion */
class EnsureClubRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();
        abort_unless($user, 403);
        $club = app(CurrentClub::class)->get();
        $enums = array_map(fn ($r) => Role::from($r), $roles);
        if (! $user->hasRole($enums, $club) || ! ($user->is_superadmin || $user->membershipIn($club)?->active)) {
            abort(403, 'No tienes permiso para esta sección.');
        }

        return $next($request);
    }
}
