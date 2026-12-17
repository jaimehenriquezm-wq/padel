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

        $partnerId = collect($r->playerIds())->first(fn ($id) => $id !== $notifiable->id);
        $partner = $partnerId ? ($r->player1_id === $partnerId ? $r->player1 : $r->player2) : null;
        $mail = (new MailMessage)->from(config('mail.from.address'), $club->name)
            ->subject("{$club->name}: inscripción en {$t->name}")
            ->greeting('Hola '.$notifiable->name.',')
            ->line("Quedaste inscrito en **{$t->name}** · {$category->fullName()} ({$t->dateRange()}".($t->venue ? ", {$t->venue}" : '').').');
        if ($partner) {
            $mail->line("Tu pareja: {$partner->name}.");
        } elseif ($r->looking_for_partner) {
            $mail->line('Te inscribiste buscando pareja: el club te avisará cuando te asigne una.');
        }
        $mail->line('Estado: '.$r->status->getLabel().($r->balance() > 0 ? ' · por pagar '.Money::clp($r->balance()) : ''));
        if ($r->balance() > 0 && $t->payment_info) {
            $mail->line('Cómo pagar: '.$t->payment_info);
        }

        return $mail->line('Cuando se sortee tu categoría te enviaremos tus partidos: rivales, día, hora y cancha.')
            ->action('Ver el torneo', route('club.tournaments.show', ['club' => $club->slug, 'tournament' => $t->slug]));
    }
}
