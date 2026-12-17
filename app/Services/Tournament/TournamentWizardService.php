<?php

namespace App\Services\Tournament;

use App\Enums\TournamentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Crea un torneo completo desde el asistente: el torneo y todas sus categorías en una sola transacción.
 * Los datos llegan ya validados con las mismas reglas que la ficha del torneo (TournamentController).
 */
class TournamentWizardService
{
    public const MAX_CATEGORIES = 20;

    /**
     * @param  array<string, mixed>  $tournament  campos del torneo ya validados
     * @param  list<array<string, mixed>>  $categories  categorías ya validadas
     * @param  bool  $publish  true = abre inscripciones; false = queda como borrador
     */
    public function create(Club $club, User $organizer, array $tournament, array $categories, bool $publish, ?UploadedFile $cover = null): Tournament
    {
        if (! $categories) {
            throw new BusinessRuleException('Agrega al menos una categoría.');
        }
        if (count($categories) > self::MAX_CATEGORIES) {
            throw new BusinessRuleException('Un torneo puede tener como máximo '.self::MAX_CATEGORIES.' categorías.');
        }
        $names = array_map(fn ($c) => mb_strtolower(trim($c['name']).'|'.($c['gender'] ?? '')), $categories);
        if (count($names) !== count(array_unique($names))) {
            throw new BusinessRuleException('Hay dos categorías con el mismo nombre y rama: cámbiale el nombre a una.');
        }

        $path = $cover?->store("tournaments/{$club->id}", 'public');

        try {
            return DB::transaction(function () use ($club, $organizer, $tournament, $categories, $publish, $path) {
                $t = Tournament::create(array_merge($tournament, [
                    'club_id' => $club->id,
                    'organizer_id' => $organizer->id,
                    'status' => $publish ? TournamentStatus::Registration : TournamentStatus::Draft,
                    'cover_path' => $path,
                ]));
                foreach (array_values($categories) as $i => $data) {
                    TournamentCategory::create($data + ['club_id' => $club->id, 'tournament_id' => $t->id, 'sort' => $i]);
                }
                AuditLog::record('tournament.created', $t, "Torneo «{$t->name}» creado con el asistente (".count($categories).' '
                    .(count($categories) === 1 ? 'categoría' : 'categorías').', '.($publish ? 'inscripciones abiertas' : 'borrador').')');

                return $t;
            });
        } catch (\Throwable $e) {
            if ($path) {
                Storage::disk('public')->delete($path);
            }
            throw $e;
        }
    }
}
