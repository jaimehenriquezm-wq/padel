<?php

namespace App\Services\Tournament;

use App\Enums\TournamentStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\CourtBlock;
use App\Models\Payment;
use App\Models\RankingPoint;
use App\Models\Reservation;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Support\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Eliminar y duplicar torneos. */
class TournamentAdminService
{
    /**
     * Elimina el torneo con todo lo suyo: categorías, inscripciones, cuadros, partidos, bloqueos de cancha,
     * canchas de otros clubes y puntos de ranking. No se puede si hay pagos recibidos (hay que reembolsarlos antes,
     * para que la caja cuadre).
     */
    public function delete(Tournament $tournament, ?User $actor = null): void
    {
        // Un torneo finalizado es historia del club: sus puntos de ranking y resultados quedan. Se puede ocultar del sitio.
        if ($tournament->status === TournamentStatus::Finished) {
            throw new BusinessRuleException('Un torneo finalizado no se elimina: sus resultados y puntos de ranking quedan en el historial de los jugadores. Si no quieres mostrarlo, ocúltalo del sitio.');
        }
        $categoryIds = TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->pluck('id');
        $registrationIds = TournamentRegistration::withoutGlobalScopes()->whereIn('tournament_category_id', $categoryIds)->pluck('id');
        $payments = Payment::withoutGlobalScopes()->where('payable_type', (new TournamentRegistration)->getMorphClass())
            ->whereIn('payable_id', $registrationIds);
        $paid = (int) (clone $payments)->where('status', 'paid')->sum('amount');
        if ($paid > 0) {
            throw new BusinessRuleException('Este torneo tiene pagos recibidos por '.Money::clp($paid).'. Reembolsa esos pagos desde las inscripciones antes de eliminarlo, para que la caja cuadre.');
        }

        $name = $tournament->name;
        $cover = $tournament->cover_path;
        DB::transaction(function () use ($tournament, $categoryIds, $payments) {
            (clone $payments)->delete();
            RankingPoint::withoutGlobalScopes()->where('tournament_id', $tournament->id)->delete();
            CourtBlock::withoutGlobalScopes()->where('tournament_id', $tournament->id)->delete();
            Reservation::withoutGlobalScopes()->where('tournament_id', $tournament->id)->update(['tournament_id' => null]);
            // Primero las categorías (arrastran partidos, grupos, inscripciones y sorteos) y después el torneo
            // (arrastra sus canchas de otros clubes, que ya no tienen partidos).
            TournamentCategory::withoutGlobalScopes()->whereIn('id', $categoryIds)->get()->each->delete();
            $tournament->delete();
        });
        if ($cover && ! Tournament::withoutGlobalScopes()->where('cover_path', $cover)->exists()) {
            Storage::disk('public')->delete($cover);
        }
        AuditLog::record('tournament.deleted', null, "Torneo eliminado: {$name}", ['tournament_id' => $tournament->id, 'by' => $actor?->id]);
    }

    /** Crea una copia en borrador con los mismos datos y categorías (sin inscripciones, cuadros ni resultados). */
    public function duplicate(Tournament $tournament, ?User $actor = null): Tournament
    {
        return DB::transaction(function () use ($tournament, $actor) {
            $copy = $tournament->replicate(['slug', 'status', 'schedule_options', 'created_at', 'updated_at']);
            $copy->name = Str::limit($tournament->name, 110, '').' (copia)';
            $copy->status = TournamentStatus::Draft;
            if ($tournament->cover_path && Storage::disk('public')->exists($tournament->cover_path)) {
                $ext = pathinfo($tournament->cover_path, PATHINFO_EXTENSION);
                $path = 'tournaments/'.$tournament->club_id.'/'.Str::random(32).($ext ? '.'.$ext : '');
                Storage::disk('public')->copy($tournament->cover_path, $path);
                $copy->cover_path = $path;
            }
            $copy->save();

            foreach (TournamentCategory::withoutGlobalScopes()->where('tournament_id', $tournament->id)->orderBy('sort')->orderBy('id')->get() as $category) {
                $c = $category->replicate(['created_at', 'updated_at']);
                $c->tournament_id = $copy->id;
                $c->status = 'registration';
                $c->save();
            }
            AuditLog::record('tournament.duplicated', $copy, "Copia de {$tournament->name}", ['from' => $tournament->id, 'by' => $actor?->id]);

            return $copy;
        });
    }
}
