<?php

namespace App\Services;

use App\Enums\TournamentType;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\InterclubMatch;
use App\Models\InterclubPair;
use App\Models\InterclubTeam;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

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
     * Parejas numeradas de cada equipo, por categoría. Las del club se sincronizan con la nómina: cada pareja
     * inscrita recibe el siguiente número libre; si se retira y no tiene partidos, se quita.
     *
     * @return Collection<int, InterclubPair>
     */
    public function pairs(Tournament $tournament): Collection
    {
        $own = $this->ownTeam($tournament);
        $categories = $tournament->categories()->withoutGlobalScopes()->where('tournament_id', $tournament->id)
            ->with(['registrations' => fn ($q) => $q->withoutGlobalScopes()])->get();
        $used = InterclubMatch::withoutGlobalScopes()->where('tournament_id', $tournament->id)->get(['pair1_id', 'pair2_id'])
            ->flatMap(fn ($m) => [$m->pair1_id, $m->pair2_id])->filter()->countBy();
        foreach ($categories as $category) {
            $mine = InterclubPair::withoutGlobalScopes()->where('tournament_category_id', $category->id)->where('team_id', $own->id)->get();
            $active = $category->registrations->filter->isActive()->sortBy('id');
            foreach ($mine as $pair) {
                if ($pair->tournament_registration_id && ! $active->contains('id', $pair->tournament_registration_id) && ! isset($used[$pair->id])) {
                    $pair->delete();
                }
            }
            $linked = $mine->pluck('tournament_registration_id')->filter()->all();
            foreach ($active as $reg) {
                if (! in_array($reg->id, $linked, true)) {
                    $this->createPair($tournament, $category->id, $own->id, ['tournament_registration_id' => $reg->id]);
                }
            }
        }

        return InterclubPair::withoutGlobalScopes()->with('registration.player1', 'registration.player2')
            ->where('tournament_id', $tournament->id)->orderBy('tournament_category_id')->orderBy('team_id')->orderBy('number')->get()
            ->each(fn ($p) => $p->setAttribute('matches_count', (int) ($used[$p->id] ?? 0)));
    }

    /** Agrega parejas a un equipo rival en una categoría (con nombres opcionales). */
    public function addPairs(Tournament $tournament, int $categoryId, InterclubTeam $team, int $count = 1, array $names = []): void
    {
        $this->ensureInterclub($tournament);
        if ($team->tournament_id !== $tournament->id) {
            throw new BusinessRuleException('Ese equipo no es de este interclub.');
        }
        if ($team->is_own) {
            throw new BusinessRuleException('Las parejas del club salen de la nómina: inscríbelas en «Nómina».');
        }
        TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->findOrFail($categoryId);
        $count = max(1, min(30, $count));
        for ($i = 0; $i < $count; $i++) {
            $this->createPair($tournament, $categoryId, $team->id, ['names' => trim((string) ($names[$i] ?? '')) ?: null]);
        }
    }

    public function updatePair(InterclubPair $pair, ?string $names): InterclubPair
    {
        if ($pair->tournament_registration_id) {
            throw new BusinessRuleException('Esta pareja es de la nómina del club: cámbiala desde «Nómina».');
        }
        $pair->update(['names' => trim((string) $names) ?: null]);

        return $pair;
    }

    /**
     * Vincula una pareja del club cargada sólo con nombres (p. ej. desde el fixture) con su inscripción en la nómina.
     * Si la inscripción ya tenía su pareja automática sin partidos, ésta se quita para no duplicarla.
     */
    public function linkPair(InterclubPair $pair, int $registrationId): InterclubPair
    {
        if (! $pair->team?->is_own) {
            throw new BusinessRuleException('Sólo las parejas del club se vinculan con la nómina.');
        }
        $reg = TournamentRegistration::withoutGlobalScopes()->where('tournament_category_id', $pair->tournament_category_id)->find($registrationId)
            ?? throw new BusinessRuleException('Esa inscripción no es de esta categoría.');
        DB::transaction(function () use ($pair, $reg) {
            $other = InterclubPair::withoutGlobalScopes()->where('tournament_registration_id', $reg->id)->where('id', '!=', $pair->id)->first();
            if ($other) {
                $used = InterclubMatch::withoutGlobalScopes()->where(fn ($q) => $q->where('pair1_id', $other->id)->orWhere('pair2_id', $other->id))->exists();
                if ($used) {
                    throw new BusinessRuleException('Esa inscripción ya tiene su propia pareja con partidos.');
                }
                $other->delete();
            }
            $pair->update(['tournament_registration_id' => $reg->id]);
            InterclubMatch::withoutGlobalScopes()->where('pair1_id', $pair->id)->update(['team1_registration_id' => $reg->id]);
            InterclubMatch::withoutGlobalScopes()->where('pair2_id', $pair->id)->update(['team2_registration_id' => $reg->id]);
        });

        return $pair;
    }

    /**
     * Lee un fixture pegado: una línea por partido con «hora | cancha | categoría | pareja del equipo 1 | pareja del equipo 2»
     * (separado por tabulaciones, «|» o «;»; las parejas también pueden ir juntas con « vs »). Las líneas de «cancha libre»
     * y los encabezados se ignoran.
     *
     * @return array{rows: list<array{line: int, time: ?string, court: ?string, category: string, pair1: string, pair2: string}>, errors: list<string>}
     */
    public function parseFixture(string $text): array
    {
        $rows = [];
        $errors = [];
        foreach (preg_split('/\r\n|\r|\n/', $text) as $i => $raw) {
            $line = trim($raw);
            if ($line === '' || preg_match('/cancha\s+libre|^horario\b/iu', $line)) {
                continue;
            }
            $parts = array_values(array_filter(array_map('trim', preg_split('/\t|\||;/', $line)), fn ($p) => $p !== ''));
            if (count($parts) === 4 && preg_match('/\s+vs\.?\s+/iu', $parts[3])) {
                [$a, $b] = preg_split('/\s+vs\.?\s+/iu', $parts[3], 2);
                $parts = [$parts[0], $parts[1], $parts[2], trim($a), trim($b)];
            }
            if (count($parts) !== 5) {
                $errors[] = 'Línea '.($i + 1).': se esperan 5 datos (hora | cancha | categoría | pareja | pareja rival).';

                continue;
            }
            [$time, $court, $category, $pair1, $pair2] = $parts;
            $hhmm = preg_match('/(\d{1,2})[:.h](\d{2})/u', $time, $t) ? sprintf('%02d:%02d', $t[1], $t[2]) : null;
            if (! $hhmm && trim($time) !== '-') {
                $errors[] = 'Línea '.($i + 1).": no entiendo la hora «{$time}» (usa 08:00).";

                continue;
            }
            $rows[] = ['line' => $i + 1, 'time' => $hhmm, 'court' => trim(preg_replace('/^cancha\s*/iu', '', $court)) ?: null,
                'category' => $category, 'pair1' => $pair1, 'pair2' => $pair2];
        }

        return ['rows' => $rows, 'errors' => $errors];
    }

    /**
     * Crea los partidos de un fixture pegado (ver parseFixture). Las categorías que no existen se crean; las parejas se
     * buscan por nombre en su equipo y categoría (las del club, también en la nómina) y si no están se crean con nombres.
     *
     * @return array{matches: int, pairs: int, categories: int}
     */
    public function importFixture(Tournament $tournament, string $text, int $team1Id, int $team2Id, ?string $date = null): array
    {
        $this->ensureInterclub($tournament);
        $teams = $this->teams($tournament)->keyBy('id');
        $team1 = $teams[$team1Id] ?? throw new BusinessRuleException('Elige el equipo de la primera pareja de cada línea.');
        $team2 = $teams[$team2Id] ?? throw new BusinessRuleException('Elige el equipo de la segunda pareja de cada línea.');
        if ($team1->id === $team2->id) {
            throw new BusinessRuleException('Las dos parejas de cada línea deben ser de equipos distintos.');
        }
        ['rows' => $rows, 'errors' => $errors] = $this->parseFixture($text);
        if ($errors) {
            throw new BusinessRuleException(implode(' ', array_slice($errors, 0, 5)).(count($errors) > 5 ? ' (y '.(count($errors) - 5).' más)' : ''));
        }
        if (! $rows) {
            throw new BusinessRuleException('No encontré partidos en el texto pegado.');
        }
        $day = $date ? Carbon::parse($date)->toDateString() : $tournament->starts_on->toDateString();
        $stats = ['matches' => 0, 'pairs' => 0, 'categories' => 0];

        DB::transaction(function () use ($tournament, $rows, $team1, $team2, $day, &$stats) {
            $this->pairs($tournament); // sincroniza las parejas de la nómina antes de buscar por nombre
            $categories = $tournament->categories()->withoutGlobalScopes()->where('tournament_id', $tournament->id)->get();
            $catFor = function (string $name) use ($tournament, &$categories, &$stats) {
                $found = $categories->first(fn ($c) => $this->norm($c->name) === $this->norm($name));
                if ($found) {
                    return $found;
                }
                $low = mb_strtolower($name);
                $gender = str_contains($low, 'dama') ? 'female' : (str_contains($low, 'mixt') ? 'mixed' : 'male');
                $cat = TournamentCategory::create(['club_id' => $tournament->club_id, 'tournament_id' => $tournament->id, 'name' => $name,
                    'level' => null, 'gender' => $gender, 'format' => 'round_robin', 'capacity' => null, 'price' => 0, 'sort' => $categories->count()]);
                $categories->push($cat);
                $stats['categories']++;

                return $cat;
            };
            $pairFor = function (TournamentCategory $cat, InterclubTeam $team, string $names) use ($tournament, &$stats) {
                $pairs = InterclubPair::withoutGlobalScopes()->with('registration.player1', 'registration.player2')
                    ->where('tournament_category_id', $cat->id)->where('team_id', $team->id)->get();
                $found = $pairs->first(fn ($p) => $this->norm($p->registration?->name() ?? $p->names ?? '') === $this->norm($names)
                    || ($p->registration && $this->samePlayers($p->registration, $names)));
                if ($found) {
                    return $found;
                }
                $stats['pairs']++;

                return $this->createPair($tournament, $cat->id, $team->id, ['names' => $names]);
            };
            foreach ($rows as $row) {
                $cat = $catFor($row['category']);
                $p1 = $pairFor($cat, $team1, $row['pair1']);
                $p2 = $pairFor($cat, $team2, $row['pair2']);
                InterclubMatch::create(['club_id' => $tournament->club_id, 'tournament_id' => $tournament->id, 'tournament_category_id' => $cat->id,
                    'team1_id' => $team1->id, 'team2_id' => $team2->id, 'pair1_id' => $p1->id, 'pair2_id' => $p2->id,
                    'team1_registration_id' => $p1->tournament_registration_id, 'team2_registration_id' => $p2->tournament_registration_id,
                    'scheduled_at' => $row['time'] ? Carbon::parse("{$day} {$row['time']}") : null, 'court' => $row['court']]);
                $stats['matches']++;
            }
        });
        AuditLog::record('interclub.fixture_imported', $tournament, "Fixture pegado: {$stats['matches']} partidos, {$stats['pairs']} parejas nuevas, {$stats['categories']} categorías nuevas");

        return $stats;
    }

    protected function norm(string $text): string
    {
        return trim(preg_replace('/\s+/', ' ', Str::lower(Str::ascii($text))));
    }

    /** La inscripción tiene a los mismos jugadores que el texto «Nombre Apellido / Nombre Apellido». */
    protected function samePlayers(TournamentRegistration $reg, string $names): bool
    {
        $wanted = collect(explode('/', $names))->map(fn ($n) => $this->norm($n))->filter()->sort()->values()->all();
        $have = collect([$reg->player1?->name, $reg->player2?->name])->filter()->map(fn ($n) => $this->norm($n))->sort()->values()->all();

        return $wanted && $wanted === $have;
    }

    public function removePair(InterclubPair $pair): void
    {
        if ($pair->tournament_registration_id) {
            throw new BusinessRuleException('Esta pareja es de la nómina del club: retírala desde «Nómina».');
        }
        if (InterclubMatch::withoutGlobalScopes()->where(fn ($q) => $q->where('pair1_id', $pair->id)->orWhere('pair2_id', $pair->id))->exists()) {
            throw new BusinessRuleException("La pareja {$pair->number} tiene partidos: elimínalos primero.");
        }
        $pair->delete();
    }

    protected function createPair(Tournament $tournament, int $categoryId, int $teamId, array $attrs): InterclubPair
    {
        $next = (int) InterclubPair::withoutGlobalScopes()->where('tournament_category_id', $categoryId)->where('team_id', $teamId)->max('number') + 1;

        return InterclubPair::create(['club_id' => $tournament->club_id, 'tournament_id' => $tournament->id,
            'tournament_category_id' => $categoryId, 'team_id' => $teamId, 'number' => $next] + $attrs);
    }

    /** @return list<array<string, mixed>> */
    public function presentPairs(Tournament $tournament): array
    {
        return $this->pairs($tournament)->map(fn (InterclubPair $p) => [
            'id' => $p->id, 'category_id' => $p->tournament_category_id, 'team_id' => $p->team_id, 'number' => $p->number,
            'names' => $p->registration?->name() ?? $p->names, 'from_roster' => (bool) $p->tournament_registration_id, 'registration_id' => $p->tournament_registration_id,
            'label' => $p->label(), 'matches' => (int) $p->matches_count,
        ])->all();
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
        return InterclubMatch::withoutGlobalScopes()->with(['registration1.player1', 'registration1.player2', 'registration2.player1', 'registration2.player2',
            'pair1.registration', 'pair2.registration'])
            ->where('tournament_id', $tournament->id)
            ->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->orderBy('id')->get()
            ->map(fn (InterclubMatch $m) => [
                'id' => $m->id, 'category_id' => $m->tournament_category_id, 'label' => $m->label,
                'team1_id' => $m->team1_id, 'team2_id' => $m->team2_id, 'pair1_id' => $m->pair1_id, 'pair2_id' => $m->pair2_id,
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
        // Con parejas numeradas, el equipo y la categoría salen de la pareja elegida.
        $pairs = [];
        foreach ([1, 2] as $side) {
            if (! empty($data["pair{$side}_id"])) {
                $pairs[$side] = InterclubPair::withoutGlobalScopes()->where('tournament_id', $tournament->id)->find($data["pair{$side}_id"])
                    ?? throw new BusinessRuleException('Esa pareja no es de este interclub.');
                $data["team{$side}_id"] = $pairs[$side]->team_id;
                $data['category_id'] ??= $pairs[$side]->tournament_category_id;
            }
        }
        if (count($pairs) === 2 && $pairs[1]->tournament_category_id !== $pairs[2]->tournament_category_id) {
            throw new BusinessRuleException('Las dos parejas deben ser de la misma categoría.');
        }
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
            $out["pair{$side}_id"] = isset($pairs[$side]) ? $pairs[$side]->id : null;
            if (isset($pairs[$side])) {
                $out["team{$side}_registration_id"] = $pairs[$side]->tournament_registration_id;
                $out["team{$side}_names"] = null;

                continue;
            }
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
