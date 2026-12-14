<?php

use App\Services\ReminderService;
use App\Services\ReservationService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('padelea:cerrar-reservas', function (ReservationService $reservations) {
    $n = $reservations->closeFinished();
    $this->info("Reservas marcadas como jugadas: {$n}");
})->purpose('Marca como jugadas las reservas confirmadas o pendientes que ya terminaron');

// Cada 15 minutos pasa a «jugada» lo que ya terminó (el personal puede corregir a «no se presentó»).
Schedule::command('padelea:cerrar-reservas')->everyFifteenMinutes()->withoutOverlapping();

Artisan::command('padelea:recordar-reservas', function (ReminderService $reminders) {
    $n = $reminders->sendDue();
    $this->info("Recordatorios enviados: {$n}");
})->purpose('Envía por correo el recordatorio de las reservas que empiezan dentro del plazo del club');

Schedule::command('padelea:recordar-reservas')->everyTenMinutes()->withoutOverlapping();
