<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Aviso de seguridad: la contraseña de la cuenta cambió. */
class PasswordChangedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public string $when, public ?string $ip = null) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Tu contraseña de Padelea cambió')
            ->greeting('Hola '.$notifiable->name.',')
            ->line("La contraseña de tu cuenta se cambió el {$this->when}".($this->ip ? " desde la dirección {$this->ip}" : '').'.')
            ->line('Si fuiste tú, no tienes que hacer nada.')
            ->line('Si no fuiste tú, crea una nueva contraseña de inmediato con este enlace y avisa al club:')
            ->action('Crear una nueva contraseña', route('password.request'));
    }
}
