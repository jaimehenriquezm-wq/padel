<?php

namespace App\Http\Middleware;

use App\Support\CurrentClub;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Exige permisos del perfil en el club activo.
 * club.can            → cualquier permiso del panel (ser personal del club)
 * club.can:a.b|c.d    → al menos uno de los permisos indicados
 */
class EnsureClubPermission
{
    public function handle(Request $request, Closure $next, ?string $permissions = null): Response
    {
        $user = $request->user();
        abort_unless($user, 403);
        $club = app(CurrentClub::class)->get();
        $mine = $user->permissionsIn($club);
        $needed = $permissions ? explode('|', $permissions) : [];

        if ($mine === [] || ($needed && ! array_intersect($needed, $mine))) {
            abort(403, 'Tu perfil no tiene acceso a esta sección.');
        }

        return $next($request);
    }
}
