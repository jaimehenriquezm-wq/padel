<?php

use App\Exceptions\BusinessRuleException;
use App\Http\Middleware\EnsureClubPermission;
use App\Http\Middleware\EnsureSuperadmin;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\ResolveClub;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'club' => ResolveClub::class,
            'club.can' => EnsureClubPermission::class,
            'superadmin' => EnsureSuperadmin::class,
        ]);
        $middleware->prependToPriorityList(
            before: SubstituteBindings::class,
            prepend: ResolveClub::class,
        );
        $middleware->web(append: [
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Una regla de negocio incumplida es un aviso para el usuario, no un error del sistema: no se registra en el log.
        $exceptions->dontReport(BusinessRuleException::class);
        // Una regla de negocio incumplida vuelve al formulario con el mensaje, sin pantalla de error.
        $exceptions->render(function (BusinessRuleException $e, Request $request) {
            if ($request->expectsJson() && ! $request->header('X-Inertia')) {
                return response()->json(['message' => $e->getMessage()], 422);
            }

            return back()->with('error', $e->getMessage())->withInput();
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
