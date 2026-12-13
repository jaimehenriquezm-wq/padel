<?php

namespace App\Notifications;

use App\Models\Sanction;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class SanctionNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Sanction $sanction, public string $event) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $club = $this->sanction->club;
        $mail = (new MailMessage)->from(config('mail.from.address'), $club->name);

        if ($this->event === 'lifted') {
            return $mail->subject("{$club->name}: tu sanción terminó")
                ->greeting('Hola '.$notifiable->name.',')
                ->line('Tu sanción en el club fue levantada. Ya puedes volver a reservar e inscribirte con normalidad.');
        }

        return $mail->subject("{$club->name}: aviso disciplinario")
            ->greeting('Hola '.$notifiable->name.',')
            ->line('El club registró la siguiente medida disciplinaria:')
            ->line($this->sanction->summary())
            ->line($this->sanction->description ?? '')
            ->line('Si tienes dudas, contacta a la administración del club.');
    }
}
