<?php

namespace App\Services;

use App\Enums\TournamentType;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\InterclubMatch;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use Illuminate\Support\Carbon;

/**
 * Partidos de un interclub cargados a mano (los cruces los define el club local) y marcador por club.
 */
class InterclubService
{
    /**
     * @param  array{category_id?: ?int, registration_id?: ?int, our_names?: ?string, rival_names: string, scheduled_at?: ?string, court?: ?string}  $data
     */
    public function add(Tournament $tournament, array $data): InterclubMatch
    {
        $this->ensureInterclub($tournament);

        return tap(InterclubMatch::create(['club_id' => $tournament->club_id, 'tournament_id' => $tournament->id] + $this->attributes($tournament, $data)),
            fn (InterclubMatch $m) => AuditLog::record('interclub.match_added', $tournament, "Partido de interclub: {$m->ourName()} vs {$m->rival_names}"));
    }

    public function update(InterclubMatch $match, array $data): InterclubMatch
    {
        $match->update($this->attributes($match->tournament, $data));

        return $match;
    }

    /**
     * Resultado en sets («6-3 4-6 10-8», el primer número es del club). Sin sets se puede indicar sólo quién ganó.
     * Un resultado vacío y sin ganador deja el partido por jugar.
     */
    public function record(InterclubMatch $match, ?string $score, ?string $winner = null): InterclubMatch
    {
        $score = trim((string) $score);
        if ($score !== '') {
            [$normalized, $fromSets] = $this->parseScore($score);
            $winner ??= $fromSets;
            $score = $normalized;
        }
        if ($winner !== null && ! in_array($winner, [InterclubMatch::US, InterclubMatch::THEM], true)) {
            throw new BusinessRuleException('Indica quién ganó el partido.');
        }
        if ($score !== '' && $winner === null) {
            throw new BusinessRuleException('Con ese resultado no queda claro quién ganó: indícalo.');
        }
        $match->update(['score' => $score ?: null, 'winner' => $winner]);
        AuditLog::record('interclub.result', $match->tournament, "Resultado interclub: {$match->ourName()} vs {$match->rival_names}: "
            .($winner ? ($score ?: '').' ('.($winner === InterclubMatch::US ? 'gana el club' : 'gana el rival').')' : 'borrado'));

        return $match;
    }

    public function remove(InterclubMatch $match): void
    {
        AuditLog::record('interclub.match_removed', $match->tournament, "Partido de interclub eliminado: {$match->ourName()} vs {$match->rival_names}");
        $match->delete();
    }

    /**
     * Marcador por club. Para ganar el interclub hay que ganar más de la mitad de los partidos cargados.
     *
     * @return array{us: int, them: int, pending: int, total: int, to_win: int, need: int, decided: ?string}
     */
    public function scoreboard(Tournament $tournament, ?int $categoryId = null): array
    {
        $matches = InterclubMatch::withoutGlobalScopes()->where('tournament_id', $tournament->id)
            ->when($categoryId, fn ($q) => $q->where('tournament_category_id', $categoryId))->get(['winner']);
        $us = $matches->where('winner', InterclubMatch::US)->count();
        $them = $matches->where('winner', InterclubMatch::THEM)->count();
        $total = $matches->count();
        $toWin = intdiv($total, 2) + 1;

        return [
            'us' => $us, 'them' => $them, 'pending' => $total - $us - $them, 'total' => $total, 'to_win' => $toWin,
            'need' => max(0, $toWin - $us),
            'decided' => $total === 0 ? null : ($us >= $toWin ? InterclubMatch::US : ($them >= $toWin ? InterclubMatch::THEM : null)),
        ];
    }

    /** @return list<array<string, mixed>> */
    public function present(Tournament $tournament): array
    {
        return InterclubMatch::withoutGlobalScopes()->with('registration.player1', 'registration.player2')
            ->where('tournament_id', $tournament->id)
            ->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->orderBy('id')->get()
            ->map(fn (InterclubMatch $m) => [
                'id' => $m->id, 'category_id' => $m->tournament_category_id, 'registration_id' => $m->tournament_registration_id,
                'our_name' => $m->ourName(), 'our_names' => $m->our_names, 'rival_names' => $m->rival_names,
                'scheduled_at' => $m->scheduled_at?->format('Y-m-d\TH:i'), 'court' => $m->court, 'score' => $m->score, 'winner' => $m->winner,
            ])->all();
    }

    /** @return array{0: string, 1: ?string} resultado normalizado y ganador según los sets */
    public function parseScore(string $score): array
    {
        preg_match_all('/(\d{1,2})\s*[-–\/]\s*(\d{1,2})/', $score, $sets, PREG_SET_ORDER);
        if (! $sets) {
            throw new BusinessRuleException('Escribe el resultado por sets, con los games del club primero: «6-3 6-4».');
        }
        $ours = $theirs = 0;
        $parts = [];
        foreach ($sets as [, $a, $b]) {
            $parts[] = ((int) $a).'-'.((int) $b);
            if ((int) $a > (int) $b) {
                $ours++;
            } elseif ((int) $b > (int) $a) {
                $theirs++;
            }
        }

        return [implode(' ', $parts), $ours === $theirs ? null : ($ours > $theirs ? InterclubMatch::US : InterclubMatch::THEM)];
    }

    protected function attributes(Tournament $tournament, array $data): array
    {
        $category = null;
        if (! empty($data['category_id'])) {
            $category = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->find($data['category_id'])
                ?? throw new BusinessRuleException('Esa categoría no es de este interclub.');
        }
        $registration = null;
        if (! empty($data['registration_id'])) {
            $registration = TournamentRegistration::withoutGlobalScopes()->whereIn('tournament_category_id', $tournament->categories()->withoutGlobalScopes()->pluck('id'))
                ->find($data['registration_id']) ?? throw new BusinessRuleException('Esa pareja no está inscrita en este interclub.');
            $category ??= $registration->category;
        }
        $rival = trim((string) ($data['rival_names'] ?? ''));
        if ($rival === '') {
            throw new BusinessRuleException('Escribe los nombres de la pareja rival.');
        }

        return [
            'tournament_category_id' => $category?->id,
            'tournament_registration_id' => $registration?->id,
            'our_names' => $registration ? null : (trim((string) ($data['our_names'] ?? '')) ?: null),
            'rival_names' => $rival,
            'scheduled_at' => ! empty($data['scheduled_at']) ? Carbon::parse($data['scheduled_at']) : null,
            'court' => trim((string) ($data['court'] ?? '')) ?: null,
        ];
    }

    protected function ensureInterclub(Tournament $tournament): void
    {
        if ($tournament->type !== TournamentType::Interclub) {
            throw new BusinessRuleException('Los partidos a mano son sólo para interclubes.');
        }
    }
}
