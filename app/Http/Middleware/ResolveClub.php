<?php

namespace App\Http\Middleware;

use App\Models\Club;
use App\Support\CurrentClub;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

/** Fija el club activo a partir del subdominio o del segmento /c/{club}. */
class ResolveClub
{
    public function __construct(protected CurrentClub $current) {}

    public function handle(Request $request, Closure $next): Response
    {
        $param = $request->route('club');
        $club = $param instanceof Club ? $param : Club::where('slug', $param)->first();
        abort_unless($club, 404, 'Club no encontrado');

        if (! $club->isOperational() && ! $request->user()?->is_superadmin) {
            // Al personal se le explica qué pasa; al público, un aviso neutro.
            $staff = (bool) array_diff($request->user()?->membershipIn($club)?->roles ?? [], ['jugador', 'profesor']);
            abort(403, $staff ? 'El club está suspendido; contacta a Padelea para reactivarlo.' : 'Este club no está disponible por ahora.');
        }

        $this->current->set($club);
        URL::defaults(['club' => $club->slug]);
        $request->route()->forgetParameter('club');

        return $next($request);
    }
}
