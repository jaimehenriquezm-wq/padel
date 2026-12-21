<?php

namespace App\Notifications;

use App\Models\Reservation;
use App\Support\Money;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Reserva creada, cancelada o recordatorio. */
class ReservationNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Reservation $reservation, public string $event = 'created') {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $r = $this->reservation;
        $club = $r->club;
        $when = $r->starts_at->translatedFormat('l j \d\e F').' a las '.$r->starts_at->format('H:i');
        $subject = match ($this->event) {
            'cancelled' => 'Reserva cancelada',
            'reminder' => 'Recordatorio de tu reserva',
            default => 'Reserva confirmada',
        };

        $mail = (new MailMessage)->from(config('mail.from.address'), $club->name)
            ->subject("{$club->name}: {$subject}")
            ->greeting('Hola '.$notifiable->name.',');

        if ($this->event === 'cancelled') {
            $mail->line("Tu reserva del {$when} en {$r->court->name} fue cancelada.");
            if ($r->cancellation_charge > 0) {
                $mail->line('Por cancelar fuera de plazo se aplica un cargo de '.Money::clp($r->cancellation_charge).'.');
            }

            return $mail;
        }

        $mail->line(($this->event === 'reminder' ? 'Te recordamos que hay una reserva a tu nombre: ' : 'Hay una reserva a tu nombre: ')."{$r->court->name}, {$when} ({$r->minutes()} min).");
        // El valor sólo si el club lo pide: quien recibe el correo puede no ser quien paga la cancha.
        if ($club->setting('reservation_email_price')) {
            $mail->line('Valor: '.Money::clp($r->total).($r->balance() > 0 ? ' · se paga en el club.' : ' · pagado.'));
        }
        if ($club->address) {
            $mail->line('Dirección: '.$club->address.($club->city ? ', '.$club->city : ''));
        }

        return $mail->line('Si no puedes asistir, avisa con al menos '.$club->setting('free_cancel_hours').' horas para no tener cargo.');
    }
}
