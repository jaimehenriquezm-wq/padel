<?php

namespace App\Notifications;

use App\Models\Club;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Aviso al jugador de que el club cambió su categoría. */
class CategoryChangedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Club $club, public ?string $category) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $now = $this->category ?: 'sin categoría';

        return (new MailMessage)->from(config('mail.from.address'), $this->club->name)
            ->subject("Tu categoría en {$this->club->name} ahora es {$now}")
            ->greeting('Hola '.$notifiable->name.',')
            ->line("Tu categoría en {$this->club->name} ahora es {$now}.")
            ->line('Con ella se revisa en qué categorías de torneo puedes inscribirte. Si tienes dudas, habla con el club.');
    }
}
