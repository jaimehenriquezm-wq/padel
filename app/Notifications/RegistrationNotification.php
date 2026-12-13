<?php

namespace App\Notifications;

use App\Models\TournamentRegistration;
use App\Support\Money;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class RegistrationNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public TournamentRegistration $registration) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $r = $this->registration;
        $category = $r->category;
        $t = $category->tournament;
        $club = $t->club;

        return (new MailMessage)->from(config('mail.from.address'), $club->name)
            ->subject("{$club->name}: inscripción en {$t->name}")
            ->greeting('Hola '.$notifiable->name.',')
            ->line("Quedaste inscrito en {$t->name} · {$category->name} ({$t->dateRange()}).")
            ->line('Estado: '.$r->status->getLabel().($r->balance() > 0 ? ' · saldo por pagar '.Money::clp($r->balance()) : ''))
            ->line('Sigue el cuadro y los resultados en el sitio del club.');
    }
}
