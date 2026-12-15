<?php

namespace App\Services;

use App\Enums\ReservationStatus;
use App\Enums\SanctionScope;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Reservation;
use App\Models\Sanction;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\SanctionNotification;
use Illuminate\Database\Eloquent\Collection;

class SanctionService
{
    public function apply(Club $club, User $player, array $data, ?User $by = null): Sanction
    {
        $sanction = Sanction::create([
            'club_id' => $club->id,
            'user_id' => $player->id,
            'type' => $data['type'],
            'scope' => $data['scope'] ?? SanctionScope::All->value,
            'reason' => $data['reason'],
            'description' => $data['description'] ?? null,
            'starts_at' => $data['starts_at'] ?? now(),
            'ends_at' => $data['ends_at'] ?? null,
            'evidence_path' => $data['evidence_path'] ?? null,
            'applied_by' => $by?->id ?? auth()->id(),
            'confirmed' => $data['confirmed'] ?? true,
            'auto_suggested' => $data['auto_suggested'] ?? false,
        ]);
        AuditLog::record('sanction.applied', $sanction, $player->name.': '.$sanction->summary());
        if ($sanction->confirmed) {
            $this->notify($sanction, 'applied');
        }

        return $sanction;
    }

    public function confirm(Sanction $sanction, ?User $by = null): Sanction
    {
        $sanction->update(['confirmed' => true, 'applied_by' => $by?->id ?? auth()->id(), 'starts_at' => now()]);
        AuditLog::record('sanction.confirmed', $sanction, 'Sanción sugerida confirmada');
        $this->notify($sanction, 'applied');

        return $sanction;
    }

    public function lift(Sanction $sanction, string $reason, ?User $by = null): Sanction
    {
        $sanction->update(['lifted_at' => now(), 'lifted_by' => $by?->id ?? auth()->id(), 'lift_reason' => $reason]);
        AuditLog::record('sanction.lifted', $sanction, 'Sanción levantada: '.$reason);
        $this->notify($sanction, 'lifted');

        return $sanction;
    }

    /** Reservas e inscripciones futuras afectadas por una sanción (para que el admin decida si cancelarlas). */
    public function affectedBookings(Sanction $sanction): array
    {
        $reservations = in_array($sanction->scope, [SanctionScope::All, SanctionScope::Reservations], true)
            ? Reservation::withoutGlobalScopes()->where('club_id', $sanction->club_id)->where('user_id', $sanction->user_id)
                ->whereIn('status', [ReservationStatus::Pending->value, ReservationStatus::Confirmed->value])
                ->where('starts_at', '>', now())->get()
            : new Collection;
        $registrations = in_array($sanction->scope, [SanctionScope::All, SanctionScope::Tournaments], true)
            ? TournamentRegistration::withoutGlobalScopes()->where('club_id', $sanction->club_id)
                ->where(fn ($q) => $q->where('player1_id', $sanction->user_id)->orWhere('player2_id', $sanction->user_id))
                ->whereIn('status', ['pending', 'confirmed', 'waitlist'])
                // Sólo categorías aún sin sortear de torneos que no han terminado: no se tocan cuadros en juego ni torneos cerrados.
                ->whereHas('category', fn ($c) => $c->withoutGlobalScopes()->whereDoesntHave('matches', fn ($m) => $m->withoutGlobalScopes())
                    ->whereHas('tournament', fn ($t) => $t->withoutGlobalScopes()->whereIn('status', ['draft', 'registration', 'in_progress'])))
                ->get()
            : new Collection;

        return ['reservations' => $reservations, 'registrations' => $registrations];
    }

    protected function notify(Sanction $sanction, string $event): void
    {
        $user = $sanction->user;
        if ($user?->email) {
            rescue(fn () => $user->notify(new SanctionNotification($sanction, $event)), report: true);
        }
    }
}
