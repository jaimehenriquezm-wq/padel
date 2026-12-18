<?php

namespace App\Services;

use App\Enums\TournamentType;
use App\Models\Club;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;

/**
 * Participación de los jugadores en los eventos del club (torneos, americanos, interclubes) durante un año:
 * sirve para premiar a quienes más participan.
 */
class ParticipationService
{
    /**
     * @return list<array{user_id: int, name: ?string, phone: ?string, total: int, by_type: array<string, int>, events: list<array{name: string, slug: string, type: string, date: string}>}>
     */
    public function table(Club $club, int $year, ?string $type = null): array
    {
        $regs = TournamentRegistration::withoutGlobalScopes()
            ->where('tournament_registrations.club_id', $club->id)
            ->whereIn('tournament_registrations.status', ['pending', 'confirmed'])
            ->join('tournament_categories', 'tournament_categories.id', '=', 'tournament_registrations.tournament_category_id')
            ->join('tournaments', 'tournaments.id', '=', 'tournament_categories.tournament_id')
            ->whereYear('tournaments.starts_on', $year)
            ->where('tournaments.status', '!=', 'cancelled')
            ->when($type, fn ($q) => $q->where('tournaments.type', $type))
            ->orderBy('tournaments.starts_on')
            ->get(['tournament_registrations.player1_id', 'tournament_registrations.player2_id', 'tournaments.id as t_id',
                'tournaments.name as t_name', 'tournaments.slug as t_slug', 'tournaments.type as t_type', 'tournaments.starts_on as t_date']);

        $rows = [];
        foreach ($regs as $r) {
            foreach (array_filter([$r->player1_id, $r->player2_id]) as $uid) {
                $rows[$uid] ??= ['user_id' => (int) $uid, 'total' => 0, 'by_type' => [], 'events' => []];
                // Un jugador inscrito en dos categorías del mismo evento cuenta una vez.
                if (isset($rows[$uid]['events'][$r->t_id])) {
                    continue;
                }
                $rows[$uid]['events'][$r->t_id] = ['name' => $r->t_name, 'slug' => $r->t_slug, 'type' => $r->t_type,
                    'date' => substr((string) $r->t_date, 0, 10)];
                $rows[$uid]['total']++;
                $rows[$uid]['by_type'][$r->t_type] = ($rows[$uid]['by_type'][$r->t_type] ?? 0) + 1;
            }
        }

        $users = User::whereIn('id', array_keys($rows))->get(['id', 'name', 'phone'])->keyBy('id');
        $out = array_map(fn ($row) => $row + ['name' => $users[$row['user_id']]->name ?? null, 'phone' => $users[$row['user_id']]->phone ?? null], $rows);
        usort($out, fn ($a, $b) => [$b['total'], $a['name']] <=> [$a['total'], $b['name']]);

        return array_map(fn ($row) => [...$row, 'events' => array_values($row['events'])], $out);
    }

    /** Años con eventos (para el selector), del más reciente al más antiguo; incluye el actual. */
    public function years(Club $club): array
    {
        return Tournament::withoutGlobalScopes()->where('club_id', $club->id)->pluck('starts_on')
            ->map(fn ($d) => (int) $d->format('Y'))->push((int) now()->format('Y'))->unique()->sortDesc()->values()->all();
    }

    /** @return array<string, string> */
    public function types(): array
    {
        return TournamentType::options();
    }
}
