<?php

namespace App\Services;

use App\Enums\ClubStatus;
use App\Enums\ReservationStatus;
use App\Enums\ReservationType;
use App\Models\Club;
use App\Models\Reservation;
use App\Notifications\ReservationNotification;

/** Recordatorio por correo de las reservas próximas (horas según el ajuste «reminder_hours» del club). */
class ReminderService
{
    /** Envía los recordatorios pendientes de todos los clubes y devuelve cuántos salieron. */
    public function sendDue(): int
    {
        $sent = 0;
        $clubs = Club::query()->where('status', '!=', ClubStatus::Suspended->value)->get();
        foreach ($clubs as $club) {
            $hours = (int) $club->setting('reminder_hours');
            if ($hours <= 0) {
                continue;
            }
            $now = now();
            $limit = $now->copy()->addHours($hours);

            $due = Reservation::withoutGlobalScopes()->with(['user', 'court', 'club'])
                ->where('club_id', $club->id)
                ->whereIn('status', [ReservationStatus::Pending->value, ReservationStatus::Confirmed->value])
                ->where('type', '!=', ReservationType::Tournament->value)
                ->whereNull('reminded_at')
                ->whereNotNull('user_id')
                ->where('starts_at', '>', $now)
                ->where('starts_at', '<=', $limit)
                ->get();

            foreach ($due as $reservation) {
                // Quien reservó dentro de la ventana ya recibió la confirmación: no se le repite.
                if ($reservation->created_at && $reservation->created_at->gt($reservation->starts_at->copy()->subHours($hours))) {
                    continue;
                }
                $reservation->forceFill(['reminded_at' => $now])->saveQuietly();
                if ($reservation->user?->email) {
                    rescue(fn () => $reservation->user->notify(new ReservationNotification($reservation, 'reminder')), report: true);
                    $sent++;
                }
            }
        }

        return $sent;
    }
}
