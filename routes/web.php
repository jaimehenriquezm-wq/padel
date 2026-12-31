<?php

use App\Http\Controllers\Club\Account\AccountController;
use App\Http\Controllers\Club\Admin;
use App\Http\Controllers\Club\Public;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\Platform;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Plataforma Padelea (dominio raíz)
|--------------------------------------------------------------------------
*/
$domain = config('padelea.domain');

// Con subdominios, la portada de Padelea vive solo en el dominio raíz: sin esto, «/» de
// padelissimo.padelea.cl respondería con ella. El resto (inicio, acceso, ajustes, plataforma)
// responde en cualquier host para que funcione también dentro de cada club.
$home = Route::get('/', [HomeController::class, 'index'])->name('home');
if ($domain) {
    $home->domain($domain);
}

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
    Route::get('jugadores/{user}', [Public\PlayerController::class, 'show'])->whereNumber('user')->name('club.players.show');
    Route::get('reservar', [Public\BookingController::class, 'index'])->name('club.booking');

    // ── Cuenta del jugador / profesor ──────────────────────────────────
    Route::middleware('auth')->group(function () {
        Route::post('reservar', [Public\BookingController::class, 'store'])->name('club.booking.store');
        Route::get('mi-cuenta', [AccountController::class, 'show'])->name('club.account');
        Route::post('mi-cuenta/reservas/{reservation}/cancelar', [AccountController::class, 'cancel'])->name('club.account.cancel');
        Route::get('torneos/{tournament}/buscar-pareja', [Public\TournamentPartnerController::class, 'search'])->name('club.tournaments.partners')->middleware('throttle:60,1');
        Route::post('torneos/{tournament}/inscribirme', [Public\TournamentController::class, 'register'])->name('club.tournaments.register');
        Route::post('torneos/{tournament}/inscripciones/{registration}/cancelar', [Public\TournamentController::class, 'cancel'])->name('club.tournaments.cancel');
        Route::put('torneos/{tournament}/inscripciones/{registration}/restricciones', [Public\TournamentController::class, 'availability'])->name('club.tournaments.availability');
    });

    // ── Gestión interna ────────────────────────────────────────────────
    // Cada acción exige un permiso del perfil (App\Enums\Permission); «club.can» solo exige ser personal del club.
    Route::prefix('admin')->name('admin.')->middleware(['auth', 'club.can'])->group(function () {
        $can = fn (string ...$p) => 'club.can:'.implode('|', $p);

        Route::get('/', [Admin\DashboardController::class, 'index'])->name('dashboard');

        // Reservas
        Route::get('reservas', [Admin\ReservationController::class, 'grid'])->name('reservations.grid')->middleware($can('reservations.view'));
        Route::get('reservas/lista', [Admin\ReservationController::class, 'index'])->name('reservations.index')->middleware($can('reservations.view'));
        Route::get('reservas/cotizar', [Admin\ReservationController::class, 'quote'])->name('reservations.quote')->middleware($can('reservations.manage'));
        Route::post('reservas', [Admin\ReservationController::class, 'store'])->name('reservations.store')->middleware($can('reservations.manage'));
        Route::get('reservas/{reservation}', [Admin\ReservationController::class, 'show'])->name('reservations.show')->middleware($can('reservations.view'));
        Route::post('reservas/{reservation}/mover', [Admin\ReservationController::class, 'move'])->name('reservations.move')->middleware($can('reservations.manage'));
        Route::post('reservas/{reservation}/cancelar', [Admin\ReservationController::class, 'cancel'])->name('reservations.cancel')->middleware($can('reservations.cancel'));
        Route::post('reservas/{reservation}/quitar-multa', [Admin\ReservationController::class, 'waiveCharge'])->name('reservations.waive-charge')->middleware($can('reservations.discount'));
        Route::delete('reservas/{reservation}', [Admin\ReservationController::class, 'destroy'])->name('reservations.destroy')->middleware($can('reservations.cancel'));
        Route::post('reservas/{reservation}/consumos', [Admin\ReservationController::class, 'addExtra'])->name('reservations.extras.store')->middleware($can('payments.collect'));
        Route::delete('reservas/{reservation}/consumos/{sale}', [Admin\ReservationController::class, 'removeExtra'])->name('reservations.extras.destroy')->middleware($can('payments.collect'));
        Route::post('reservas/{reservation}/jugadores/{slot}/cobrar-todo', [Admin\ReservationController::class, 'payPlayer'])->whereNumber('slot')->name('reservations.players.pay-all')->middleware($can('payments.collect'));
        Route::post('reservas/{reservation}/cobrar-todo', [Admin\ReservationController::class, 'payAll'])->name('reservations.pay-all')->middleware($can('payments.collect'));
        Route::post('reservas/{reservation}/pagos/{payment}/anular', [Admin\ReservationController::class, 'voidPayment'])->name('reservations.payments.void')->middleware($can('payments.refund'));
        Route::post('reservas/{reservation}/valor', [Admin\ReservationController::class, 'price'])->name('reservations.price')->middleware($can('reservations.discount'));
        Route::post('reservas/{reservation}/estado', [Admin\ReservationController::class, 'status'])->name('reservations.status')->middleware($can('reservations.manage'));
        Route::post('reservas/{reservation}/pagos', [Admin\ReservationController::class, 'pay'])->name('reservations.pay')->middleware($can('payments.collect'));
        Route::put('reservas/{reservation}/jugadores/{slot}', [Admin\ReservationController::class, 'setPlayer'])->whereNumber('slot')->name('reservations.players.set')->middleware($can('reservations.manage'));
        Route::delete('reservas/{reservation}/jugadores/{slot}', [Admin\ReservationController::class, 'clearPlayer'])->whereNumber('slot')->name('reservations.players.clear')->middleware($can('reservations.manage'));
        Route::post('reservas/{reservation}/jugadores/{slot}/descuento', [Admin\ReservationController::class, 'playerDiscount'])->whereNumber('slot')->name('reservations.players.discount')->middleware($can('reservations.discount'));
        Route::post('turnos-fijos', [Admin\ReservationController::class, 'storeSeries'])->name('series.store')->middleware($can('reservations.manage'));
        Route::post('turnos-fijos/{series}/cancelar', [Admin\ReservationController::class, 'cancelSeries'])->name('series.cancel')->middleware($can('reservations.cancel'));
        Route::post('bloqueos', [Admin\ScheduleController::class, 'storeBlock'])->name('blocks.store')->middleware($can('reservations.manage'));
        Route::delete('bloqueos/{block}', [Admin\ScheduleController::class, 'destroyBlock'])->name('blocks.destroy')->middleware($can('reservations.manage'));

        // Caja, ventas y rendiciones
        Route::get('caja', [Admin\CashController::class, 'index'])->name('cash.index')->middleware($can('cash.view'));
        Route::get('deudores', [Admin\DebtController::class, 'index'])->name('debts.index')->middleware($can('cash.view'));
        Route::post('caja/abrir', [Admin\CashController::class, 'open'])->name('cash.open')->middleware($can('cash.register'));
        Route::post('caja/{register}/cerrar', [Admin\CashController::class, 'close'])->name('cash.close')->middleware($can('cash.register'));
        Route::post('ventas', [Admin\CashController::class, 'sale'])->name('sales.store')->middleware($can('sales.create'));
        Route::post('ventas/{sale}/pagos', [Admin\CashController::class, 'paySale'])->name('sales.pay')->middleware($can('payments.collect'));
        Route::post('ventas/{sale}/anular', [Admin\CashController::class, 'voidSale'])->name('sales.void')->middleware($can('payments.refund'));
        Route::post('gastos', [Admin\CashController::class, 'expense'])->name('expenses.store')->middleware($can('expenses.create'));
        Route::post('rendiciones', [Admin\CashController::class, 'handover'])->name('handovers.store')->middleware($can('cash.handover'));
        Route::post('rendiciones/{handover}/confirmar', [Admin\CashController::class, 'confirmHandover'])->name('handovers.confirm')->middleware($can('cash.confirm_handovers'));
        Route::post('pagos/{payment}/reembolso', [Admin\CashController::class, 'refund'])->name('payments.refund')->middleware($can('payments.refund'));
        Route::post('pagos/{payment}/metodo', [Admin\CashController::class, 'changeMethod'])->name('payments.method')->middleware($can('payments.refund'));

        // Productos y stock
        Route::get('clubes-externos', [Admin\PartnerClubController::class, 'index'])->name('partner-clubs.index');
        Route::post('clubes-externos', [Admin\PartnerClubController::class, 'store'])->name('partner-clubs.store');
        Route::get('productos', [Admin\ProductController::class, 'index'])->name('products.index')->middleware($can('products.manage', 'products.restock'));
        Route::get('productos/{product}/movimientos', [Admin\ProductController::class, 'movements'])->name('products.movements')->middleware($can('products.manage', 'products.restock'));
        Route::post('productos', [Admin\ProductController::class, 'store'])->name('products.store')->middleware($can('products.manage'));
        Route::put('productos/{product}', [Admin\ProductController::class, 'update'])->name('products.update')->middleware($can('products.manage'));
        Route::post('productos/{product}/ingreso', [Admin\ProductController::class, 'restock'])->name('products.restock')->middleware($can('products.manage', 'products.restock'));
        Route::post('productos/{product}/retiro', [Admin\ProductController::class, 'withdraw'])->name('products.withdraw')->middleware($can('products.manage', 'products.restock'));
        Route::post('productos/{product}/ajuste', [Admin\ProductController::class, 'adjust'])->name('products.adjust')->middleware($can('products.manage'));

        // Jugadores (la búsqueda la usan también reservas, caja y torneos)
        Route::get('jugadores', [Admin\MemberController::class, 'index'])->name('members.index')->middleware($can('members.view'));
        Route::get('jugadores/buscar', [Admin\MemberController::class, 'search'])->name('members.search')
            ->middleware($can('members.view', 'reservations.manage', 'sales.create', 'tournaments.manage'));
        Route::post('jugadores', [Admin\MemberController::class, 'store'])->name('members.store')->middleware($can('members.manage'));
        Route::get('jugadores/{user}', [Admin\MemberController::class, 'show'])->name('members.show')->middleware($can('members.view'));
        Route::put('jugadores/{user}', [Admin\MemberController::class, 'update'])->name('members.update')->middleware($can('members.manage', 'members.profiles'));
        Route::delete('jugadores/{user}', [Admin\MemberController::class, 'destroy'])->name('members.destroy')->middleware($can('members.manage'));
        Route::post('jugadores/{user}/invitar', [Admin\MemberController::class, 'invite'])->name('members.invite')->middleware([$can('members.manage'), 'throttle:6,1']);
        Route::post('jugadores/{user}/subir-categoria', [Admin\MemberController::class, 'promote'])->name('members.promote')->middleware($can('members.manage'));
        Route::post('jugadores/{user}/desbloquear', [Admin\MemberController::class, 'unlock'])->name('members.unlock')->middleware($can('members.manage'));

        // Turnos del personal
        Route::get('turnos', [Admin\ShiftController::class, 'index'])->name('shifts.index')->middleware($can('shifts.view'));
        Route::get('turnos/reporte', [Admin\ShiftController::class, 'report'])->name('shifts.report')->middleware($can('shifts.report'));
        Route::get('turnos/reporte/exportar', [Admin\ShiftController::class, 'export'])->name('shifts.export')->middleware($can('shifts.report'));
        Route::middleware($can('shifts.manage'))->group(function () {
            Route::post('turnos', [Admin\ShiftController::class, 'store'])->name('shifts.store');
            Route::post('turnos/copiar-semana', [Admin\ShiftController::class, 'copyWeek'])->name('shifts.copy');
            Route::put('turnos/{shift}', [Admin\ShiftController::class, 'update'])->name('shifts.update');
            Route::delete('turnos/{shift}', [Admin\ShiftController::class, 'destroy'])->name('shifts.destroy');
            Route::post('turnos/{shift}/asistencia', [Admin\ShiftController::class, 'attendance'])->name('shifts.attendance');
        });

        // Torneos
        Route::get('torneos', [Admin\TournamentController::class, 'index'])->name('tournaments.index')->middleware($can('tournaments.view'));
        Route::get('torneos/participacion', [Admin\TournamentController::class, 'participation'])->name('tournaments.participation')->middleware($can('tournaments.view'));
        // Asistente para crear torneos (antes de torneos/{tournament} para que «nuevo» no se lea como un torneo).
        Route::middleware($can('tournaments.manage'))->group(function () {
            Route::get('torneos/nuevo', [Admin\TournamentWizardController::class, 'create'])->name('tournaments.create');
            Route::post('torneos/asistente', [Admin\TournamentWizardController::class, 'storeWizard'])->name('tournaments.wizard');
            Route::get('torneos/vista-previa', [Admin\TournamentWizardController::class, 'preview'])->name('tournaments.preview');
        });
        Route::get('torneos/{tournament}', [Admin\TournamentController::class, 'show'])->name('tournaments.show')->middleware($can('tournaments.view'));
        Route::post('inscripciones/{registration}/pagos', [Admin\TournamentController::class, 'payRegistration'])->name('registrations.pay')->middleware($can('payments.collect'));
        Route::post('inscripciones/{registration}/consumos', [Admin\TournamentController::class, 'addRegistrationExtra'])->name('registrations.extras.store')->middleware($can('payments.collect'));
        Route::delete('inscripciones/{registration}/consumos/{sale}', [Admin\TournamentController::class, 'removeRegistrationExtra'])->name('registrations.extras.destroy')->middleware($can('payments.collect'));
        Route::post('inscripciones/{registration}/consumos/cobrar', [Admin\TournamentController::class, 'payRegistrationExtras'])->name('registrations.extras.pay')->middleware($can('payments.collect'));
        Route::post('inscripciones/{registration}/consumos/{sale}/anular-pago', [Admin\TournamentController::class, 'voidRegistrationExtraPayment'])->name('registrations.extras.void')->middleware($can('payments.refund'));
        Route::post('inscripciones/{registration}/rebaja', [Admin\TournamentController::class, 'discountRegistration'])->name('registrations.discount')->middleware($can('reservations.discount'));
        Route::post('inscripciones/{registration}/pagos/{payment}/reembolso', [Admin\TournamentController::class, 'refundRegistration'])->name('registrations.refund')->middleware($can('payments.refund'));
        Route::middleware($can('tournaments.manage'))->group(function () {
            Route::post('torneos', [Admin\TournamentController::class, 'store'])->name('tournaments.store');
            Route::put('torneos/{tournament}', [Admin\TournamentController::class, 'update'])->name('tournaments.update');
            Route::delete('torneos/{tournament}', [Admin\TournamentController::class, 'destroy'])->name('tournaments.destroy');
            Route::post('torneos/{tournament}/duplicar', [Admin\TournamentController::class, 'duplicate'])->name('tournaments.duplicate');
            Route::post('torneos/{tournament}/visibilidad', [Admin\TournamentController::class, 'visibility'])->name('tournaments.visibility');
            Route::post('torneos/{tournament}/cerrar', [Admin\TournamentController::class, 'close'])->name('tournaments.close');
            // Interclub: partidos cargados a mano y resultados.
            Route::post('torneos/{tournament}/interclub/equipos', [Admin\InterclubController::class, 'storeTeam'])->name('interclub.teams.store');
            Route::put('interclub/equipos/{team}', [Admin\InterclubController::class, 'updateTeam'])->name('interclub.teams.update');
            Route::delete('interclub/equipos/{team}', [Admin\InterclubController::class, 'destroyTeam'])->name('interclub.teams.destroy');
            Route::post('torneos/{tournament}/interclub/parejas', [Admin\InterclubController::class, 'storePairs'])->name('interclub.pairs.store');
            Route::put('interclub/parejas/{pair}', [Admin\InterclubController::class, 'updatePair'])->name('interclub.pairs.update');
            Route::post('interclub/parejas/{pair}/vincular', [Admin\InterclubController::class, 'linkPair'])->name('interclub.pairs.link');
            Route::post('torneos/{tournament}/interclub/fixture', [Admin\InterclubController::class, 'import'])->name('interclub.import');
            Route::delete('interclub/parejas/{pair}', [Admin\InterclubController::class, 'destroyPair'])->name('interclub.pairs.destroy');
            Route::post('torneos/{tournament}/interclub/partidos', [Admin\InterclubController::class, 'store'])->name('interclub.matches.store');
            Route::put('interclub/partidos/{match}', [Admin\InterclubController::class, 'update'])->name('interclub.matches.update');
            Route::post('interclub/partidos/{match}/resultado', [Admin\InterclubController::class, 'result'])->name('interclub.matches.result');
            Route::delete('interclub/partidos/{match}', [Admin\InterclubController::class, 'destroy'])->name('interclub.matches.destroy');
            Route::post('torneos/{tournament}/recalcular', [Admin\TournamentController::class, 'recalculate'])->name('tournaments.recalculate');
            Route::post('torneos/{tournament}/programar', [Admin\TournamentController::class, 'schedule'])->name('tournaments.schedule');
            Route::post('torneos/{tournament}/programar/simular', [Admin\TournamentController::class, 'simulateSchedule'])->name('tournaments.schedule.simulate');
            Route::get('torneos/{tournament}/programacion.csv', [Admin\TournamentController::class, 'scheduleSheet'])->name('tournaments.schedule.sheet');
            Route::post('categorias/{category}/grupos/intercambiar', [Admin\TournamentController::class, 'swapPairs'])->name('categories.swap');
            Route::post('torneos/{tournament}/categorias', [Admin\TournamentController::class, 'storeCategory'])->name('categories.store');
            Route::put('categorias/{category}', [Admin\TournamentController::class, 'updateCategory'])->name('categories.update');
            Route::delete('categorias/{category}', [Admin\TournamentController::class, 'destroyCategory'])->name('categories.destroy');
            Route::post('categorias/{category}/inscripciones', [Admin\TournamentController::class, 'register'])->name('registrations.store');
            Route::post('categorias/{category}/parejas', [Admin\TournamentController::class, 'pairSingles'])->name('categories.pair');
            Route::post('torneos/{tournament}/sorteo', [Admin\TournamentController::class, 'drawAll'])->name('tournaments.draw');
            Route::post('categorias/{category}/sorteo', [Admin\TournamentController::class, 'draw'])->name('categories.draw');
            Route::post('categorias/{category}/sorteo/borrar', [Admin\TournamentController::class, 'resetDraw'])->name('categories.reset');
            Route::post('categorias/{category}/llave', [Admin\TournamentController::class, 'knockout'])->name('categories.knockout');
            Route::post('categorias/{category}/llave/borrar', [Admin\TournamentController::class, 'resetKnockout'])->name('categories.knockout.reset');
            Route::post('categorias/{category}/ronda', [Admin\TournamentController::class, 'nextRound'])->name('categories.round');
            Route::post('categorias/{category}/rondas/{round}/iniciar', [Admin\TournamentController::class, 'startRound'])->whereNumber('round')->name('categories.round.start');
            Route::post('inscripciones/{registration}/retirar', [Admin\TournamentController::class, 'withdraw'])->name('registrations.withdraw');
            Route::put('inscripciones/{registration}', [Admin\TournamentController::class, 'updateRegistration'])->name('registrations.update');
            Route::post('inscripciones/{registration}/pareja', [Admin\TournamentController::class, 'setPartner'])->name('registrations.partner');
            Route::post('partidos/{match}/resultado', [Admin\TournamentController::class, 'result'])->name('matches.result');
            Route::post('partidos/{match}/en-vivo', [Admin\TournamentController::class, 'live'])->name('matches.live');
            Route::post('partidos/{match}/borrar-resultado', [Admin\TournamentController::class, 'clearResult'])->name('matches.clear');
            Route::post('partidos/{match}/horario', [Admin\TournamentController::class, 'assign'])->name('matches.assign');
            Route::get('partidos/{match}/sugerencias', [Admin\TournamentController::class, 'suggestions'])->name('matches.suggestions');
            Route::post('partidos/{match}/sugerencia', [Admin\TournamentController::class, 'applySuggestion'])->name('matches.suggestion');
            Route::post('torneos/{tournament}/canchas', [Admin\TournamentController::class, 'storeVenueCourt'])->name('tournaments.courts.store');
            Route::delete('torneos/{tournament}/canchas/{court}', [Admin\TournamentController::class, 'destroyVenueCourt'])->name('tournaments.courts.destroy');
            Route::put('inscripciones/{registration}/restricciones', [Admin\TournamentController::class, 'updateAvailability'])->name('registrations.availability');
        });

        // Profesores y sanciones
        Route::middleware($can('coaches.manage'))->group(function () {
            Route::get('profesores', [Admin\CoachController::class, 'index'])->name('coaches.index');
            Route::put('profesores/{user}', [Admin\CoachController::class, 'updateProfile'])->name('coaches.profile');
            Route::post('grupos', [Admin\CoachController::class, 'storeGroup'])->name('groups.store');
            Route::post('liquidaciones', [Admin\CoachController::class, 'generate'])->name('settlements.store');
            Route::post('liquidaciones/{settlement}/pagar', [Admin\CoachController::class, 'pay'])->name('settlements.pay');
            Route::delete('liquidaciones/{settlement}', [Admin\CoachController::class, 'destroySettlement'])->name('settlements.destroy');
        });
        Route::middleware($can('sanctions.manage'))->group(function () {
            Route::get('sanciones', [Admin\SanctionController::class, 'index'])->name('sanctions.index');
            Route::post('sanciones', [Admin\SanctionController::class, 'store'])->name('sanctions.store');
            Route::post('sanciones/{sanction}/levantar', [Admin\SanctionController::class, 'lift'])->name('sanctions.lift');
        });

        // Finanzas y reportes
        Route::get('finanzas', [Admin\FinanceController::class, 'index'])->name('finance.index')->middleware($can('finance.view'));
        Route::get('finanzas/resumen', [Admin\FinanceController::class, 'statement'])->name('finance.statement')->middleware($can('finance.view'));
        Route::get('finanzas/resumen/exportar', [Admin\FinanceController::class, 'exportStatement'])->name('finance.statement.export')->middleware($can('finance.view'));
        Route::middleware($can('finance.manage'))->group(function () {
            Route::post('finanzas/gastos', [Admin\FinanceController::class, 'store'])->name('finance.expenses.store');
            Route::put('finanzas/gastos/{expense}', [Admin\FinanceController::class, 'update'])->name('finance.expenses.update');
            Route::delete('finanzas/gastos/{expense}', [Admin\FinanceController::class, 'destroy'])->name('finance.expenses.destroy');
            Route::post('finanzas/gastos-fijos/copiar', [Admin\FinanceController::class, 'copyFixed'])->name('finance.expenses.copy');
        });
        Route::get('reportes', [Admin\ReportController::class, 'index'])->name('reports.index')->middleware($can('reports.view'));
        Route::get('reportes/exportar', [Admin\ReportController::class, 'export'])->name('reports.export')->middleware($can('reports.view'));

        // Configuración del club
        Route::middleware($can('courts.manage'))->group(function () {
            Route::get('canchas', [Admin\CourtController::class, 'index'])->name('courts.index');
            Route::post('canchas', [Admin\CourtController::class, 'store'])->name('courts.store');
            Route::put('canchas/{court}', [Admin\CourtController::class, 'update'])->name('courts.update');
            Route::post('tarifas', [Admin\CourtController::class, 'storeRate'])->name('rates.store');
            Route::post('tarifas/tipicas', [Admin\CourtController::class, 'storeRatePresets'])->name('rates.presets');
            Route::put('tarifas/{rate}', [Admin\CourtController::class, 'updateRate'])->name('rates.update');
            Route::delete('tarifas/{rate}', [Admin\CourtController::class, 'destroyRate'])->name('rates.destroy');
            Route::put('horario', [Admin\ScheduleController::class, 'updateHours'])->name('hours.update');
            Route::post('dias-especiales', [Admin\ScheduleController::class, 'storeSpecialDay'])->name('special-days.store');
            Route::delete('dias-especiales/{specialDay}', [Admin\ScheduleController::class, 'destroySpecialDay'])->name('special-days.destroy');
        });
        Route::get('club', [Admin\ClubSettingsController::class, 'edit'])->name('club.edit')->middleware($can('club.settings'));
        Route::post('club', [Admin\ClubSettingsController::class, 'update'])->name('club.update')->middleware($can('club.settings'));
        Route::get('auditoria', [Admin\ClubSettingsController::class, 'audit'])->name('audit')->middleware($can('audit.view'));

        // Perfiles y permisos
        Route::middleware($can('profiles.manage'))->group(function () {
            Route::get('perfiles', [Admin\ProfileController::class, 'index'])->name('profiles.index');
            Route::post('perfiles', [Admin\ProfileController::class, 'store'])->name('profiles.store');
            Route::put('perfiles/{profile}', [Admin\ProfileController::class, 'update'])->name('profiles.update');
            Route::delete('perfiles/{profile}', [Admin\ProfileController::class, 'destroy'])->name('profiles.destroy');
        });
    });
};

if ($domain) {
    $origin = fn (Request $request, string $host) => $request->getScheme().'://'.$host
        .(in_array($request->getPort(), [80, 443], true) ? '' : ':'.$request->getPort());

    // www.padelea.cl → padelea.cl
    Route::domain('www.'.$domain)->group(function () use ($domain, $origin) {
        Route::get('{path?}', fn (Request $request) => redirect()->away(
            $origin($request, $domain).$request->getRequestUri(), 301
        ))->where('path', '.*');
    });

    // Enlaces antiguos /c/{club}/… → {club}.padelea.cl/…
    Route::domain($domain)->get('c/{slug}/{path?}', function (Request $request, string $slug, ?string $path = null) use ($domain, $origin) {
        $query = $request->getQueryString();

        return redirect()->away($origin($request, $slug.'.'.$domain).'/'.$path.($query ? '?'.$query : ''), 301);
    })->where('path', '.*');

    Route::domain('{club}.'.$domain)->middleware('club')->group($clubRoutes);
} else {
    Route::prefix('c/{club}')->middleware('club')->group($clubRoutes);
}
