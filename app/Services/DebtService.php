<?php

namespace App\Services;

use App\Enums\ReservationStatus;
use App\Models\Club;
use App\Models\Reservation;
use App\Models\Sale;
use App\Models\TournamentRegistration;
use Carbon\CarbonImmutable;

/**
 * Todo lo que se le debe al club, persona por persona, para cobrarlo desde un solo lugar:
 * reservas ya empezadas (la parte de cada jugador), inscripciones a torneos (la mitad de cada jugador de la pareja,
 * también las preinscritas) y consumos anotados a la cuenta. Incluye invitados sin cuenta (por su nombre).
 */
class DebtService
{
    public function __construct(protected MatchPlayersService $players) {}

    /**
     * @return list<array{key: string, name: string, user_id: ?int, phone: ?string, total: int, oldest: string, items: list<array{kind: string, area: string, concept: string, date: string, amount: int, link: array{route: string, params: array<string, mixed>}}>}>
     */
    public function people(Club $club): array
    {
        $people = [];
        $add = function (?int $userId, string $name, ?string $phone, string $kind, string $concept, CarbonImmutable $date, int $amount, array $link) use (&$people) {
            if ($amount <= 0) {
                return;
            }
            $key = $userId ? "u{$userId}" : 'n'.mb_strtolower(trim($name));
            $people[$key] ??= ['key' => $key, 'name' => $name, 'user_id' => $userId, 'phone' => $phone, 'total' => 0, 'oldest' => $date, 'items' => []];
            $people[$key]['total'] += $amount;
            $people[$key]['phone'] ??= $phone;
            if ($date->lt($people[$key]['oldest'])) {
                $people[$key]['oldest'] = $date;
            }
            // Área: lo de torneos (inscripciones y consumos anotados a una inscripción) se separa de lo del club.
            $area = $kind === 'registration' || $link['route'] === 'admin.tournaments.show' ? 'tournament' : 'club';
            $people[$key]['items'][] = ['kind' => $kind, 'area' => $area, 'concept' => $concept, 'date' => $date->format('d/m/Y'), 'sort' => $date->timestamp, 'amount' => $amount, 'link' => $link];
        };

        // Reservas ya empezadas (o de hoy) con saldo: la parte de cada jugador; lo que no es de un cupo, al titular.
        $reservations = Reservation::withoutGlobalScopes()->with(['user', 'court', 'participants.user'])
            ->where('club_id', $club->id)->where('status', '!=', ReservationStatus::Cancelled->value)
            ->where('starts_at', '<=', now()->endOfDay())->get()
            ->filter(fn (Reservation $r) => $r->balance() > 0);
        foreach ($reservations as $r) {
            $start = CarbonImmutable::parse($r->starts_at);
            $concept = 'Reserva '.($r->court?->name ?? 'cancha').' · '.$start->format('d/m H:i');
            $link = ['route' => 'admin.reservations.grid', 'params' => ['fecha' => $start->toDateString(), 'reserva' => $r->id]];
            $left = $r->balance();
            foreach ($this->players->slots($r) ?? [] as $slot) {
                if ($slot['balance'] <= 0 || ! $slot['participant'] || $slot['slot'] === 1) {
                    continue; // los cupos vacíos y el del titular quedan en la cuenta del titular
                }
                $p = $slot['participant'];
                $amount = min($slot['balance'], $left);
                $add($p->user_id, $p->user?->name ?? $p->displayName(), $p->user?->phone ?? $p->phone, 'reservation', $concept, $start, $amount, $link);
                $left -= $amount;
            }
            $add($r->user_id, $r->holderName(), $r->holderPhone(), 'reservation', $concept, $start, $left, $link);
        }

        // Inscripciones (preinscritas o confirmadas) con saldo: cada jugador debe su mitad menos lo que pagó a su nombre.
        $registrations = TournamentRegistration::withoutGlobalScopes()->with(['player1', 'player2', 'category.tournament', 'payments'])
            ->where('club_id', $club->id)->whereIn('status', ['pending', 'confirmed'])->get()
            ->filter(fn (TournamentRegistration $t) => $t->balance() > 0);
        foreach ($registrations as $t) {
            $tournament = $t->category?->tournament;
            $concept = 'Inscripción '.($tournament?->name ?? 'torneo').' · '.($t->category?->name ?? '');
            $date = CarbonImmutable::parse($t->created_at);
            $link = ['route' => 'admin.tournaments.show', 'params' => ['tournament' => $tournament?->slug]];
            $players = array_values(array_filter([$t->player1, $t->player2]));
            if (count($players) < 2) {
                $p = $players[0] ?? null;
                $add($p?->id, $p?->name ?? $t->name(), $p?->phone, 'registration', $concept, $date, $t->balance(), $link);

                continue;
            }
            $due = $t->amountDue();
            $paidBy = $t->payments->where('status.value', 'paid')->groupBy('user_id')->map->sum('amount');
            $owes = [];
            foreach ($players as $i => $p) {
                $share = $i === 0 ? (int) ceil($due / 2) : intdiv($due, 2);
                $owes[$i] = max(0, $share - (int) ($paidBy[$p->id] ?? 0));
            }
            // Si lo pagado a nombre de cada uno no cuadra con el saldo (pagos antiguos sin nombre), manda el saldo real.
            $extra = $t->balance() - array_sum($owes);
            if ($extra < 0) {
                foreach ([1, 0] as $i) {
                    $cut = min($owes[$i], -$extra);
                    $owes[$i] -= $cut;
                    $extra += $cut;
                }
            } else {
                $owes[0] += $extra;
            }
            foreach ($players as $i => $p) {
                $add($p->id, $p->name, $p->phone, 'registration', $concept, $date, $owes[$i], $link);
            }
        }

        // Consumos anotados a la cuenta (productos, ventas de mesón), también de invitados.
        $sales = Sale::withoutGlobalScopes()->with(['user', 'participant.user'])
            ->where('club_id', $club->id)->whereNull('voided_at')->whereColumn('paid', '<', 'total')->get();
        foreach ($sales as $s) {
            $date = CarbonImmutable::parse($s->sold_at);
            $link = $s->reservation_id
                ? ['route' => 'admin.reservations.grid', 'params' => ['fecha' => $date->toDateString(), 'reserva' => $s->reservation_id]]
                : ($s->tournament_registration_id && ($reg = TournamentRegistration::withoutGlobalScopes()->with('category.tournament')->find($s->tournament_registration_id))
                    ? ['route' => 'admin.tournaments.show', 'params' => ['tournament' => $reg->category?->tournament?->slug]]
                    : ($s->user_id ? ['route' => 'admin.members.show', 'params' => ['user' => $s->user_id]] : ['route' => 'admin.cash.index', 'params' => []]));
            $user = $s->user ?? $s->participant?->user;
            $add($user?->id, $user?->name ?? $s->customerName(), $user?->phone ?? $s->participant?->phone, 'sale',
                'Consumo: '.($s->quantity > 1 ? "{$s->quantity} × " : '').$s->concept, $date, $s->balance(), $link);
        }

        $people = array_values($people);
        foreach ($people as &$p) {
            usort($p['items'], fn ($a, $b) => $a['sort'] <=> $b['sort']);
            $p['items'] = array_map(fn ($i) => array_diff_key($i, ['sort' => 1]), $p['items']);
            $p['oldest'] = $p['oldest']->format('d/m/Y');
        }
        usort($people, fn ($a, $b) => $b['total'] <=> $a['total']);

        return $people;
    }
}
