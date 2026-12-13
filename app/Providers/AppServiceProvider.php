<?php

namespace App\Providers;

use App\Support\CurrentClub;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Un solo club activo por petición.
        $this->app->scoped(CurrentClub::class);
    }

    public function boot(): void
    {
        Carbon::setLocale('es');
        CarbonImmutable::setLocale('es');
        Date::use(CarbonImmutable::class);
    }
}
