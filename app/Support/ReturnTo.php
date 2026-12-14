<?php

namespace App\Support;

use Illuminate\Http\Request;

/**
 * «Volver a donde estaba» después de ingresar o registrarse (?volver=/c/club/reservar).
 * Solo acepta rutas internas del mismo sitio, para no abrir redirecciones a otros dominios.
 */
class ReturnTo
{
    public static function safePath(?string $path): ?string
    {
        if (! $path || ! str_starts_with($path, '/') || str_starts_with($path, '//') || str_contains($path, '\\')) {
            return null;
        }

        return $path;
    }

    public static function remember(Request $request): void
    {
        if ($path = self::safePath($request->query('volver'))) {
            $request->session()->put('url.intended', url($path));
        }
    }
}
