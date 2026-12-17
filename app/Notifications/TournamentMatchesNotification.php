<?php

namespace App\Notifications;

use App\Models\Tournament;
use App\Services\Tournament\TournamentNotifier;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Aviso al jugador con sus partidos pendientes del torneo: al publicarse el cuadro, al programarse los horarios,
 * cuando cambia un horario y cuando ya se sabe su próximo rival en la llave.
 * El detalle se arma al enviar (no al encolar), así siempre sale con la programación vigente.
 */
class TournamentMatchesNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public const DRAW = 'draw';

    public const SCHEDULE = 'schedule';

    public const CHANGE = 'change';

    public const NEXT = 'next';

    public function __construct(public Tournament $tournament, public string $kind) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $t = $this->tournament;
        $club = $t->club;
        $matches = app(TournamentNotifier::class)->pendingFor($t, $notifiable);

        [$subject, $intro] = match ($this->kind) {
            self::DRAW => ["ya está el cuadro de {$t->name}", 'Ya se sorteó tu categoría. Estos son tus partidos:'],
            self::SCHEDULE => ["tus horarios en {$t->name}", 'Ya están los horarios de tus partidos:'],
            self::CHANGE => ["cambió un horario en {$t->name}", 'Cambió la programación de uno de tus partidos. Así quedan:'],
            default => ["tu próximo partido en {$t->name}", 'Ya se sabe tu próximo rival:'],
        };

        $mail = (new MailMessage)->from(config('mail.from.address'), $club->name)
            ->subject("{$club->name}: {$subject}")
            ->greeting('Hola '.$notifiable->name.',')
            ->line($intro);

        if (! $matches) {
            $mail->line('Por ahora no tienes partidos pendientes.');
        }
        foreach (array_slice($matches, 0, 10) as $m) {
            $mail->line("**{$m['when']}** — {$m['label']}: contra {$m['rivals']}".($m['partner'] ? " (juegas con {$m['partner']})" : '').'.');
        }
        if (count($matches) > 10) {
            $mail->line('Y '.(count($matches) - 10).' partidos más: revísalos en el sitio del club.');
        }

        $contact = $club->whatsapp ?: $club->phone;

        return $mail->action('Ver el torneo', route('club.tournaments.show', ['club' => $club->slug, 'tournament' => $t->slug]))
            ->line('Llega 15 minutos antes de cada partido.'.($contact ? " Si no puedes a esa hora, avisa al club lo antes posible: {$contact}." : ''));
    }
}
