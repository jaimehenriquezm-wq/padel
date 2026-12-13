<?php

use App\Services\ReservationService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('padelea:cerrar-reservas', function (ReservationService $reservations) {
    $n = $reservations->closeFinished();
    $this->info("Reservas marcadas como jugadas: {$n}");
})->purpose('Marca como jugadas las reservas confirmadas o pendientes que ya terminaron');

// Cada 15 minutos pasa a «jugada» lo que ya terminó (el personal puede corregir a «no se presentó»).
Schedule::command('padelea:cerrar-reservas')->everyFifteenMinutes()->withoutOverlapping();
