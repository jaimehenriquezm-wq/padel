<?php

use App\Http\Controllers\Club\Account\AccountController;
use App\Http\Controllers\Club\Admin;
use App\Http\Controllers\Club\Public;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\Platform;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Plataforma Padelea (dominio raíz)
|--------------------------------------------------------------------------
*/
Route::get('/', [HomeController::class, 'index'])->name('home');

Route::middleware('auth')->group(function () {
    Route::get('inicio', [HomeController::class, 'dashboard'])->name('dashboard');

    Route::prefix('plataforma')->name('platform.')->middleware('superadmin')->group(function () {
        Route::get('/', [Platform\ClubController::class, 'index'])->name('clubs.index');
        Route::get('clubes/nuevo', [Platform\ClubController::class, 'create'])->name('clubs.create');
        Route::post('clubes', [Platform\ClubController::class, 'store'])->name('clubs.store');
        Route::get('clubes/{club:id}', [Platform\ClubController::class, 'edit'])->name('clubs.edit');
        Route::put('clubes/{club:id}', [Platform\ClubController::class, 'update'])->name('clubs.update');
        Route::post('clubes/{club:id}/suscripcion', [Platform\ClubController::class, 'recordPayment'])->name('clubs.payment');
        Route::post('clubes/{club:id}/administrador', [Platform\ClubController::class, 'addAdmin'])->name('clubs.admin');
    });
});

require __DIR__.'/settings.php';
require __DIR__.'/auth.php';

/*
|--------------------------------------------------------------------------
| Club: subdominio en producción ({club}.padelea.cl), /c/{club} en local
|--------------------------------------------------------------------------
*/
$clubRoutes = function () {
    // ── Sitio público ──────────────────────────────────────────────────
    Route::get('/', [Public\HomeController::class, 'show'])->name('club.home');
    Route::get('torneos', [Public\TournamentController::class, 'index'])->name('club.tournaments');
    Route::get('torneos/{tournament}', [Public\TournamentController::class, 'show'])->name('club.tournaments.show');
    Route::get('torneos/{tournament}/partidos/{match}', [Public\TournamentController::class, 'match'])->name('club.matches.show');
    Route::get('torneos/{tournament}/tv', [Public\TournamentController::class, 'tv'])->name('club.tournaments.tv');
    Route::get('ranking', [Public\RankingController::class, 'index'])->name('club.ranking');
    Route::get('reservar', [Public\BookingController::class, 'index'])->name('club.booking');

    // ── Cuenta del jugador / profesor ──────────────────────────────────
    Route::middleware('auth')->group(function () {
        Route::post('reservar', [Public\BookingController::class, 'store'])->name('club.booking.store');
        Route::get('mi-cuenta', [AccountController::class, 'show'])->name('club.account');
        Route::post('mi-cuenta/reservas/{reservation}/cancelar', [AccountController::class, 'cancel'])->name('club.account.cancel');
        Route::post('torneos/{tournament}/inscribirme', [Public\TournamentController::class, 'register'])->name('club.tournaments.register');
    });

    // ── Gestión interna ────────────────────────────────────────────────
    Route::prefix('admin')->name('admin.')->middleware(['auth', 'club.role:dueno,admin,recepcion,organizador'])->group(function () {
        Route::get('/', [Admin\DashboardController::class, 'index'])->name('dashboard');

        // Reservas (recepción en adelante)
        Route::middleware('club.role:dueno,admin,recepcion')->group(function () {
            Route::get('reservas', [Admin\ReservationController::class, 'grid'])->name('reservations.grid');
            Route::get('reservas/lista', [Admin\ReservationController::class, 'index'])->name('reservations.index');
            Route::get('reservas/cotizar', [Admin\ReservationController::class, 'quote'])->name('reservations.quote');
            Route::post('reservas', [Admin\ReservationController::class, 'store'])->name('reservations.store');
            Route::get('reservas/{reservation}', [Admin\ReservationController::class, 'show'])->name('reservations.show');
            Route::post('reservas/{reservation}/mover', [Admin\ReservationController::class, 'move'])->name('reservations.move');
            Route::post('reservas/{reservation}/cancelar', [Admin\ReservationController::class, 'cancel'])->name('reservations.cancel');
            Route::post('reservas/{reservation}/estado', [Admin\ReservationController::class, 'status'])->name('reservations.status');
            Route::post('reservas/{reservation}/pagos', [Admin\ReservationController::class, 'pay'])->name('reservations.pay');
            Route::post('turnos-fijos', [Admin\ReservationController::class, 'storeSeries'])->name('series.store');
            Route::post('turnos-fijos/{series}/cancelar', [Admin\ReservationController::class, 'cancelSeries'])->name('series.cancel');
            Route::post('bloqueos', [Admin\ScheduleController::class, 'storeBlock'])->name('blocks.store');
            Route::delete('bloqueos/{block}', [Admin\ScheduleController::class, 'destroyBlock'])->name('blocks.destroy');

            // Caja, ventas y rendiciones
            Route::get('caja', [Admin\CashController::class, 'index'])->name('cash.index');
            Route::post('caja/abrir', [Admin\CashController::class, 'open'])->name('cash.open');
            Route::post('caja/{register}/cerrar', [Admin\CashController::class, 'close'])->name('cash.close');
            Route::post('ventas', [Admin\CashController::class, 'sale'])->name('sales.store');
            Route::post('gastos', [Admin\CashController::class, 'expense'])->name('expenses.store');
            Route::get('turnos', [Admin\ShiftController::class, 'index'])->name('shifts.index');
            Route::post('ventas/{sale}/pagos', [Admin\CashController::class, 'paySale'])->name('sales.pay');
            Route::post('rendiciones', [Admin\CashController::class, 'handover'])->name('handovers.store');
            Route::post('pagos/{payment}/reembolso', [Admin\CashController::class, 'refund'])->name('payments.refund');

            // Jugadores
            Route::get('jugadores', [Admin\MemberController::class, 'index'])->name('members.index');
            Route::get('jugadores/buscar', [Admin\MemberController::class, 'search'])->name('members.search');
            Route::post('jugadores', [Admin\MemberController::class, 'store'])->name('members.store');
            Route::get('jugadores/{user}', [Admin\MemberController::class, 'show'])->name('members.show');
            Route::put('jugadores/{user}', [Admin\MemberController::class, 'update'])->name('members.update');
            Route::post('jugadores/{user}/invitar', [Admin\MemberController::class, 'invite'])->name('members.invite');
        });

        // Torneos (organizador en adelante)
        Route::middleware('club.role:dueno,admin,organizador')->group(function () {
            Route::get('torneos', [Admin\TournamentController::class, 'index'])->name('tournaments.index');
            Route::post('torneos', [Admin\TournamentController::class, 'store'])->name('tournaments.store');
            Route::get('torneos/{tournament}', [Admin\TournamentController::class, 'show'])->name('tournaments.show');
            Route::put('torneos/{tournament}', [Admin\TournamentController::class, 'update'])->name('tournaments.update');
            Route::post('torneos/{tournament}/cerrar', [Admin\TournamentController::class, 'close'])->name('tournaments.close');
            Route::post('torneos/{tournament}/programar', [Admin\TournamentController::class, 'schedule'])->name('tournaments.schedule');
            Route::post('torneos/{tournament}/categorias', [Admin\TournamentController::class, 'storeCategory'])->name('categories.store');
            Route::put('categorias/{category}', [Admin\TournamentController::class, 'updateCategory'])->name('categories.update');
            Route::delete('categorias/{category}', [Admin\TournamentController::class, 'destroyCategory'])->name('categories.destroy');
            Route::post('categorias/{category}/inscripciones', [Admin\TournamentController::class, 'register'])->name('registrations.store');
            Route::post('categorias/{category}/parejas', [Admin\TournamentController::class, 'pairSingles'])->name('categories.pair');
            Route::post('categorias/{category}/sorteo', [Admin\TournamentController::class, 'draw'])->name('categories.draw');
            Route::post('categorias/{category}/sorteo/borrar', [Admin\TournamentController::class, 'resetDraw'])->name('categories.reset');
            Route::post('categorias/{category}/llave', [Admin\TournamentController::class, 'knockout'])->name('categories.knockout');
            Route::post('categorias/{category}/ronda', [Admin\TournamentController::class, 'nextRound'])->name('categories.round');
            Route::post('inscripciones/{registration}/retirar', [Admin\TournamentController::class, 'withdraw'])->name('registrations.withdraw');
            Route::post('inscripciones/{registration}/pagos', [Admin\TournamentController::class, 'payRegistration'])->name('registrations.pay');
            Route::put('inscripciones/{registration}', [Admin\TournamentController::class, 'updateRegistration'])->name('registrations.update');
            Route::post('partidos/{match}/resultado', [Admin\TournamentController::class, 'result'])->name('matches.result');
            Route::post('partidos/{match}/en-vivo', [Admin\TournamentController::class, 'live'])->name('matches.live');
            Route::post('partidos/{match}/borrar-resultado', [Admin\TournamentController::class, 'clearResult'])->name('matches.clear');
            Route::post('partidos/{match}/horario', [Admin\TournamentController::class, 'assign'])->name('matches.assign');
        });

        // Administración del club (dueño y encargado)
        Route::middleware('club.role:dueno,admin')->group(function () {
            Route::get('canchas', [Admin\CourtController::class, 'index'])->name('courts.index');
            Route::post('canchas', [Admin\CourtController::class, 'store'])->name('courts.store');
            Route::put('canchas/{court}', [Admin\CourtController::class, 'update'])->name('courts.update');
            Route::post('tarifas', [Admin\CourtController::class, 'storeRate'])->name('rates.store');
            Route::put('tarifas/{rate}', [Admin\CourtController::class, 'updateRate'])->name('rates.update');
            Route::delete('tarifas/{rate}', [Admin\CourtController::class, 'destroyRate'])->name('rates.destroy');
            Route::put('horario', [Admin\ScheduleController::class, 'updateHours'])->name('hours.update');
            Route::post('dias-especiales', [Admin\ScheduleController::class, 'storeSpecialDay'])->name('special-days.store');
            Route::delete('dias-especiales/{specialDay}', [Admin\ScheduleController::class, 'destroySpecialDay'])->name('special-days.destroy');

            Route::get('profesores', [Admin\CoachController::class, 'index'])->name('coaches.index');
            Route::put('profesores/{user}', [Admin\CoachController::class, 'updateProfile'])->name('coaches.profile');
            Route::post('grupos', [Admin\CoachController::class, 'storeGroup'])->name('groups.store');
            Route::post('liquidaciones', [Admin\CoachController::class, 'generate'])->name('settlements.store');
            Route::post('liquidaciones/{settlement}/pagar', [Admin\CoachController::class, 'pay'])->name('settlements.pay');

            Route::get('sanciones', [Admin\SanctionController::class, 'index'])->name('sanctions.index');
            Route::post('sanciones', [Admin\SanctionController::class, 'store'])->name('sanctions.store');
            Route::post('sanciones/{sanction}/levantar', [Admin\SanctionController::class, 'lift'])->name('sanctions.lift');

            Route::post('turnos', [Admin\ShiftController::class, 'store'])->name('shifts.store');
            Route::post('turnos/copiar-semana', [Admin\ShiftController::class, 'copyWeek'])->name('shifts.copy');
            Route::get('turnos/reporte', [Admin\ShiftController::class, 'report'])->name('shifts.report');
            Route::get('turnos/reporte/exportar', [Admin\ShiftController::class, 'export'])->name('shifts.export');
            Route::put('turnos/{shift}', [Admin\ShiftController::class, 'update'])->name('shifts.update');
            Route::delete('turnos/{shift}', [Admin\ShiftController::class, 'destroy'])->name('shifts.destroy');
            Route::post('turnos/{shift}/asistencia', [Admin\ShiftController::class, 'attendance'])->name('shifts.attendance');

            Route::get('finanzas', [Admin\FinanceController::class, 'index'])->name('finance.index');
            Route::post('finanzas/gastos', [Admin\FinanceController::class, 'store'])->name('finance.expenses.store');
            Route::put('finanzas/gastos/{expense}', [Admin\FinanceController::class, 'update'])->name('finance.expenses.update');
            Route::delete('finanzas/gastos/{expense}', [Admin\FinanceController::class, 'destroy'])->name('finance.expenses.destroy');
            Route::post('finanzas/gastos-fijos/copiar', [Admin\FinanceController::class, 'copyFixed'])->name('finance.expenses.copy');

            Route::get('reportes', [Admin\ReportController::class, 'index'])->name('reports.index');
            Route::get('reportes/exportar', [Admin\ReportController::class, 'export'])->name('reports.export');
            Route::post('rendiciones/{handover}/confirmar', [Admin\CashController::class, 'confirmHandover'])->name('handovers.confirm');

            Route::get('club', [Admin\ClubSettingsController::class, 'edit'])->name('club.edit');
            Route::post('club', [Admin\ClubSettingsController::class, 'update'])->name('club.update');
            Route::get('auditoria', [Admin\ClubSettingsController::class, 'audit'])->name('audit');
        });
    });
};

if ($domain = config('padelea.domain')) {
    Route::domain('{club}.'.$domain)->middleware('club')->group($clubRoutes);
} else {
    Route::prefix('c/{club}')->middleware('club')->group($clubRoutes);
}
