<?php

namespace App\Notifications;

use App\Models\Club;
use App\Services\InvitationService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Invitación a un jugador (o miembro del personal) registrado por el club para que cree su clave. */
class InvitationNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public Club $club, public string $token) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $club = $this->club;
        $days = (int) ceil(config('auth.passwords.'.InvitationService::BROKER.'.expire') / 1440);
        $url = route('password.reset', ['token' => $this->token, 'email' => $notifiable->email, 'invitacion' => 1]);

        return (new MailMessage)->from(config('mail.from.address'), $club->name)
            ->subject("{$club->name}: crea tu clave")
            ->greeting('Hola '.$notifiable->name.',')
            ->line("{$club->name} te registró en su sistema. Crea tu clave para reservar canchas, inscribirte en torneos y ver tu ranking en línea.")
            ->action('Crear mi clave', $url)
            ->line("El enlace vale por {$days} días. Si vence, puedes pedir uno nuevo con «¿Olvidaste tu contraseña?» al iniciar sesión.")
            ->line('Sitio del club: '.route('club.home', ['club' => $club->slug]));
    }
}
