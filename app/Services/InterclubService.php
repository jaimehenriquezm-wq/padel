<?php

namespace App\Services;

use App\Enums\TournamentType;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\InterclubMatch;
use App\Models\InterclubTeam;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Interclub: equipos (clubes), partidos cargados a mano entre parejas de dos equipos (los cruces los define
 * quien organiza) y tabla por equipo.
 */
class InterclubService
{
    public const MAX_TEAMS = 12;

    /** El equipo del club, que se crea solo con el nombre del club. */
    public function ownTeam(Tournament $tournament): InterclubTeam
    {
        $this->ensureInterclub($tournament);

        return InterclubTeam::withoutGlobalScopes()->firstOrCreate(
            ['tournament_id' => $tournament->id, 'is_own' => true],
            ['club_id' => $tournament->club_id, 'name' => $tournament->club->name, 'position' => 0],
        );
    }

    /** @return Collection<int, InterclubTeam> */
    public function teams(Tournament $tournament): Collection
    {
        $this->ownTeam($tournament);

        return InterclubTeam::withoutGlobalScopes()->where('tournament_id', $tournament->id)
            ->orderByDesc('is_own')->orderBy('position')->orderBy('id')->get();
    }

    public function addTeam(Tournament $tournament, string $name): InterclubTeam
    {
        $name = trim($name);
        $teams = $this->teams($tournament);
        if ($name === '') {
            throw new BusinessRuleException('Escribe el nombre del equipo.');
        }
        if ($teams->count() >= self::MAX_TEAMS) {
            throw new BusinessRuleException('Un interclub puede tener hasta '.self::MAX_TEAMS.' equipos.');
        }
        if ($teams->contains(fn ($t) => mb_strtolower($t->name) === mb_strtolower($name))) {
            throw new BusinessRuleException("Ya hay un equipo «{$name}».");
        }
        $team = InterclubTeam::create(['club_id' => $tournament->club_id, 'tournament_id' => $tournament->id, 'name' => $name,
            'position' => (int) $teams->max('position') + 1]);
        AuditLog::record('interclub.team_added', $tournament, "Equipo agregado al interclub: {$name}");

        return $team;
    }

    /** Agrega varios equipos rivales de una vez (lista separada por comas o líneas); ignora los repetidos. */
    public function addTeams(Tournament $tournament, ?string $names): void
    {
        foreach (preg_split('/[,\n;]+/', (string) $names) as $name) {
            $name = trim($name);
            if ($name !== '' && ! $this->teams($tournament)->contains(fn ($t) => mb_strtolower($t->name) === mb_strtolower($name))) {
                $this->addTeam($tournament, $name);
            }
        }
    }

    public function renameTeam(InterclubTeam $team, string $name): InterclubTeam
    {
        $name = trim($name);
        if ($name === '') {
            throw new BusinessRuleException('Escribe el nombre del equipo.');
        }
        $team->update(['name' => $name]);

        return $team;
    }

    public function removeTeam(InterclubTeam $team): void
    {
        if ($team->is_own) {
            throw new BusinessRuleException('El equipo del club no se puede quitar.');
        }
        if (InterclubMatch::withoutGlobalScopes()->where(fn ($q) => $q->where('team1_id', $team->id)->orWhere('team2_id', $team->id))->exists()) {
            throw new BusinessRuleException("«{$team->name}» tiene partidos: elimínalos primero.");
        }
        $team->delete();
    }

    /**
     * @param  array{category_id?: ?int, label?: ?string, team1_id: int, team2_id: int, team1_registration_id?: ?int, team2_registration_id?: ?int, team1_names?: ?string, team2_names?: ?string, scheduled_at?: ?string, court?: ?string}  $data
     */
    public function add(Tournament $tournament, array $data): InterclubMatch
    {
        $this->ensureInterclub($tournament);
        $match = InterclubMatch::create(['club_id' => $tournament->club_id, 'tournament_id' => $tournament->id] + $this->attributes($tournament, $data));
        AuditLog::record('interclub.match_added', $tournament, 'Partido de interclub: '.$match->fresh()->summary());

        return $match;
    }

    public function update(InterclubMatch $match, array $data): InterclubMatch
    {
        $match->update($this->attributes($match->tournament, $data));

        return $match;
    }

    /**
     * Resultado en sets («6-3 4-6 10-8», primero los games del equipo 1). Sin sets se puede indicar sólo quién ganó.
     * Vacío y sin ganador deja el partido por jugar.
     */
    public function record(InterclubMatch $match, ?string $score, ?int $winner = null): InterclubMatch
    {
        $score = trim((string) $score);
        if ($score !== '') {
            [$score, $fromSets] = $this->parseScore($score);
            $winner ??= $fromSets;
        }
        if ($winner !== null && ! in_array($winner, [1, 2], true)) {
            throw new BusinessRuleException('Indica quién ganó el partido.');
        }
        if ($score !== '' && $winner === null) {
            throw new BusinessRuleException('Con ese resultado no queda claro quién ganó: indícalo.');
        }
        $match->update(['score' => $score ?: null, 'winner' => $winner]);
        $who = $winner ? ($winner === 1 ? $match->team1->name : $match->team2->name) : null;
        AuditLog::record('interclub.result', $match->tournament, 'Resultado interclub: '.$match->summary().': '
            .($who ? trim($score.' (gana '.$who.')') : 'borrado'));

        return $match;
    }

    public function remove(InterclubMatch $match): void
    {
        AuditLog::record('interclub.match_removed', $match->tournament, 'Partido de interclub eliminado: '.$match->summary());
        $match->delete();
    }

    /**
     * Tabla por equipo (partidos ganados), de toda la competencia o de una categoría.
     * Con dos equipos también dice cuántos triunfos le faltan al club para asegurar la serie (más de la mitad).
     *
     * @return array{teams: list<array{id: int, name: string, is_own: bool, played: int, won: int, lost: int}>, total: int, pending: int, to_win: ?int, need: ?int, decided: ?int}
     */
    public function standings(Tournament $tournament, ?int $categoryId = null): array
    {
        $teams = $this->teams($tournament);
        $matches = InterclubMatch::withoutGlobalScopes()->where('tournament_id', $tournament->id)
            ->when($categoryId, fn ($q) => $q->where('tournament_category_id', $categoryId))->get();
        $rows = $teams->map(function (InterclubTeam $t) use ($matches) {
            $mine = $matches->filter(fn ($m) => in_array($t->id, [$m->team1_id, $m->team2_id], true) && $m->winner);
            $won = $mine->filter(fn ($m) => ($m->winner === 1 ? $m->team1_id : $m->team2_id) === $t->id)->count();

            return ['id' => $t->id, 'name' => $t->name, 'is_own' => $t->is_own, 'played' => $mine->count(), 'won' => $won, 'lost' => $mine->count() - $won];
        })->sortByDesc('won')->values()->all();

        $total = $matches->count();
        $pending = $matches->whereNull('winner')->count();
        $out = ['teams' => $rows, 'total' => $total, 'pending' => $pending, 'to_win' => null, 'need' => null, 'decided' => null];
        // Serie de dos equipos: gana quien se lleve más de la mitad de los partidos.
        if ($teams->count() === 2 && $total > 0) {
            $toWin = intdiv($total, 2) + 1;
            $own = collect($rows)->firstWhere('is_own', true);
            $leader = collect($rows)->first(fn ($r) => $r['won'] >= $toWin);
            $out['to_win'] = $toWin;
            $out['need'] = max(0, $toWin - $own['won']);
            $out['decided'] = $leader['id'] ?? null;
        }

        return $out;
    }

    /** @return list<array<string, mixed>> */
    public function present(Tournament $tournament): array
    {
        return InterclubMatch::withoutGlobalScopes()->with(['registration1.player1', 'registration1.player2', 'registration2.player1', 'registration2.player2'])
            ->where('tournament_id', $tournament->id)
            ->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->orderBy('id')->get()
            ->map(fn (InterclubMatch $m) => [
                'id' => $m->id, 'category_id' => $m->tournament_category_id, 'label' => $m->label,
                'team1_id' => $m->team1_id, 'team2_id' => $m->team2_id,
                'team1_registration_id' => $m->team1_registration_id, 'team2_registration_id' => $m->team2_registration_id,
                'team1_names' => $m->team1_names, 'team2_names' => $m->team2_names,
                'pair1' => $m->pairName(1), 'pair2' => $m->pairName(2),
                'scheduled_at' => $m->scheduled_at?->format('Y-m-d\TH:i'), 'court' => $m->court, 'score' => $m->score, 'winner' => $m->winner,
            ])->all();
    }

    /** @return list<array{id: int, name: string, is_own: bool}> */
    public function presentTeams(Tournament $tournament): array
    {
        return $this->teams($tournament)->map(fn ($t) => ['id' => $t->id, 'name' => $t->name, 'is_own' => $t->is_own])->all();
    }

    /** @return array{0: string, 1: ?int} resultado normalizado y ganador según los sets */
    public function parseScore(string $score): array
    {
        preg_match_all('/(\d{1,2})\s*[-–\/]\s*(\d{1,2})/', $score, $sets, PREG_SET_ORDER);
        if (! $sets) {
            throw new BusinessRuleException('Escribe el resultado por sets, primero los games del equipo de la izquierda: «6-3 6-4».');
        }
        $one = $two = 0;
        $parts = [];
        foreach ($sets as [, $a, $b]) {
            $parts[] = ((int) $a).'-'.((int) $b);
            if ((int) $a > (int) $b) {
                $one++;
            } elseif ((int) $b > (int) $a) {
                $two++;
            }
        }

        return [implode(' ', $parts), $one === $two ? null : ($one > $two ? 1 : 2)];
    }

    protected function attributes(Tournament $tournament, array $data): array
    {
        $teams = $this->teams($tournament)->keyBy('id');
        $team1 = $teams[(int) ($data['team1_id'] ?? 0)] ?? throw new BusinessRuleException('Elige los dos equipos del partido.');
        $team2 = $teams[(int) ($data['team2_id'] ?? 0)] ?? throw new BusinessRuleException('Elige los dos equipos del partido.');
        if ($team1->id === $team2->id) {
            throw new BusinessRuleException('Un partido es entre dos equipos distintos.');
        }
        $category = null;
        if (! empty($data['category_id'])) {
            $category = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->find($data['category_id'])
                ?? throw new BusinessRuleException('Esa categoría no es de este interclub.');
        }
        $out = [
            'tournament_category_id' => $category?->id,
            'label' => trim((string) ($data['label'] ?? '')) ?: null,
            'team1_id' => $team1->id,
            'team2_id' => $team2->id,
            'scheduled_at' => ! empty($data['scheduled_at']) ? Carbon::parse($data['scheduled_at']) : null,
            'court' => trim((string) ($data['court'] ?? '')) ?: null,
        ];
        foreach ([1 => $team1, 2 => $team2] as $side => $team) {
            $regId = $data["team{$side}_registration_id"] ?? null;
            $reg = null;
            // Sólo el equipo del club tiene nómina en el sistema; los otros van con nombres.
            if ($regId && $team->is_own) {
                $reg = TournamentRegistration::withoutGlobalScopes()
                    ->whereIn('tournament_category_id', $tournament->categories()->withoutGlobalScopes()->pluck('id'))->find($regId)
                    ?? throw new BusinessRuleException('Esa pareja no está en la nómina de este interclub.');
                $out['tournament_category_id'] ??= $reg->tournament_category_id;
            }
            $out["team{$side}_registration_id"] = $reg?->id;
            $out["team{$side}_names"] = $reg ? null : (trim((string) ($data["team{$side}_names"] ?? '')) ?: null);
        }

        return $out;
    }

    protected function ensureInterclub(Tournament $tournament): void
    {
        if ($tournament->type !== TournamentType::Interclub) {
            throw new BusinessRuleException('Los equipos y partidos a mano son sólo para interclubes.');
        }
    }
}
