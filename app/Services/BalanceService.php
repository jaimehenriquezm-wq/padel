<?php

namespace App\Services;

use App\Models\Club;
use App\Models\Reservation;
use App\Models\Sale;
use App\Models\TournamentRegistration;
use App\Models\User;
use Carbon\CarbonImmutable;

/** Saldos pendientes de los jugadores (reservas jugadas o canceladas tarde sin pagar, inscripciones impagas, consumos anotados a la cuenta). */
class BalanceService
{
    /** @return array<int, array{user: User, balance: int, oldest: ?CarbonImmutable, items: int}> */
    public function debtors(Club $club, ?int $olderThanDays = null): array
    {
        $rows = [];
        $reservations = Reservation::withoutGlobalScopes()->with('user')
            ->where('club_id', $club->id)->whereNotNull('user_id')
            ->whereIn('status', ['played', 'no_show', 'late_cancelled'])
            ->get()->filter(fn (Reservation $r) => $r->balance() > 0);
        foreach ($reservations as $r) {
            $this->add($rows, $r->user, $r->balance(), CarbonImmutable::parse($r->starts_at));
        }

        $registrations = TournamentRegistration::withoutGlobalScopes()->with('player1')
            ->where('club_id', $club->id)->where('status', 'confirmed')->get()
            ->filter(fn (TournamentRegistration $t) => $t->balance() > 0);
        foreach ($registrations as $t) {
            $this->add($rows, $t->player1, $t->balance(), CarbonImmutable::parse($t->created_at));
        }

        $sales = Sale::withoutGlobalScopes()->with('user')
            ->where('club_id', $club->id)->whereNotNull('user_id')->whereColumn('paid', '<', 'total')->get();
        foreach ($sales as $s) {
            $this->add($rows, $s->user, $s->balance(), CarbonImmutable::parse($s->sold_at));
        }

        if ($olderThanDays !== null) {
            $limit = now()->subDays($olderThanDays);
            $rows = array_filter($rows, fn ($r) => $r['oldest'] && $r['oldest']->lt($limit));
        }
        usort($rows, fn ($a, $b) => $b['balance'] <=> $a['balance']);

        return array_values($rows);
    }

    public function balanceFor(Club $club, int $userId): int
    {
        foreach ($this->debtors($club) as $row) {
            if ($row['user']->id === $userId) {
                return $row['balance'];
            }
        }

        return 0;
    }

    protected function add(array &$rows, ?User $user, int $amount, CarbonImmutable $date): void
    {
        if (! $user) {
            return;
        }
        $rows[$user->id] ??= ['user' => $user, 'balance' => 0, 'oldest' => null, 'items' => 0];
        $rows[$user->id]['balance'] += $amount;
        $rows[$user->id]['items']++;
        if (! $rows[$user->id]['oldest'] || $date->lt($rows[$user->id]['oldest'])) {
            $rows[$user->id]['oldest'] = $date;
        }
    }
}
