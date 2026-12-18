<?php

namespace App\Services\Tournament;

use App\Enums\CategoryGender;
use App\Enums\RegistrationStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Draw;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\RankingService;
use App\Services\SanctionGuard;
use Illuminate\Support\Facades\DB;

class RegistrationService
{
    /** Jugadores que pairSingles dejó sin pareja porque ninguna combinación cumplía la categoría. @var array<int, string> */
    public array $skipped = [];

    public function __construct(protected SanctionGuard $sanctions, protected RankingService $ranking) {}

    /**
     * Inscribe una pareja (o un jugador en americano individual, o alguien que busca pareja).
     *
     * @param  bool  $staff  el personal puede inscribir con las inscripciones cerradas
     */
    public function register(TournamentCategory $category, User $player1, ?User $player2 = null, bool $lookingForPartner = false, ?User $actor = null, bool $staff = true, ?string $notes = null): TournamentRegistration
    {
        $tournament = $category->tournament;
        if (! $staff && ! $tournament->registrationOpen()) {
            throw new BusinessRuleException('Las inscripciones de este torneo están cerradas.');
        }
        if ($category->matches()->exists()) {
            throw new BusinessRuleException('El cuadro de esta categoría ya fue sorteado; no se aceptan más inscripciones.');
        }
        if ($player2 && $player1->id === $player2->id) {
            throw new BusinessRuleException('Los dos integrantes de la pareja deben ser distintos.');
        }
        if (! $category->isIndividual() && ! $player2 && ! $lookingForPartner) {
            throw new BusinessRuleException('Indica la pareja, o marca «busco pareja».');
        }

        foreach (array_filter([$player1, $player2]) as $p) {
            $this->sanctions->assertCanCompete($p, $category->club_id);
            $this->assertGender($category, $p);
            $already = TournamentRegistration::withoutGlobalScopes()->where('tournament_category_id', $category->id)
                ->whereIn('status', ['pending', 'confirmed', 'waitlist'])
                ->where(fn ($q) => $q->where('player1_id', $p->id)->orWhere('player2_id', $p->id))->exists();
            if ($already) {
                throw new BusinessRuleException("{$p->name} ya está inscrito en esta categoría.");
            }
        }
        // Categoría de los jugadores vs. nivel de la categoría (ajuste del club «category_eligibility»).
        app(EligibilityService::class)->assertEligible($category, $player1, $player2);

        $status = $category->spotsLeft() === 0 ? RegistrationStatus::Waitlist : RegistrationStatus::Pending;
        if ($status === RegistrationStatus::Pending && $category->price === 0) {
            $status = RegistrationStatus::Confirmed;
        }

        return TournamentRegistration::create([
            'club_id' => $category->club_id,
            'tournament_category_id' => $category->id,
            'player1_id' => $player1->id,
            'player2_id' => $player2?->id,
            'looking_for_partner' => ! $category->isIndividual() && ! $player2,
            'status' => $status,
            'price' => $category->price,
            'notes' => $notes,
            'created_by' => $actor?->id,
        ]);
    }

    public function withdraw(TournamentRegistration $registration, ?string $reason = null): TournamentRegistration
    {
        $wasActive = $registration->isActive();
        $registration->update(['status' => RegistrationStatus::Withdrawn, 'notes' => trim(($registration->notes ? $registration->notes.' · ' : '').'Retiro: '.$reason)]);
        AuditLog::record('registration.withdrawn', $registration, 'Retiro de '.$registration->fullName().($reason ? ": {$reason}" : ''));

        // Con el cuadro ya sorteado no sube nadie: la lista de espera no está en la llave.
        $drawn = TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $registration->tournament_category_id)->exists();
        if ($wasActive && ! $drawn) {
            $next = TournamentRegistration::withoutGlobalScopes()->where('tournament_category_id', $registration->tournament_category_id)
                ->where('status', RegistrationStatus::Waitlist->value)->orderBy('id')->first();
            $next?->update(['status' => $next->price > 0 ? RegistrationStatus::Pending : RegistrationStatus::Confirmed]);
        }

        return $registration;
    }

    /** El jugador cancela su propia inscripción: sólo antes del sorteo y sin pagos registrados. */
    public function cancelBySelf(TournamentRegistration $registration, User $player): TournamentRegistration
    {
        if (! in_array($player->id, $registration->playerIds(), true)) {
            throw new BusinessRuleException('Esta inscripción no es tuya.');
        }
        if (! $registration->isActive() && $registration->status !== RegistrationStatus::Waitlist) {
            throw new BusinessRuleException('Esta inscripción ya no está vigente.');
        }
        if (TournamentMatch::withoutGlobalScopes()->where('tournament_category_id', $registration->tournament_category_id)->exists()) {
            throw new BusinessRuleException('El cuadro de esta categoría ya fue sorteado: para retirarte habla con el club.');
        }
        if ((int) $registration->paid > 0 || $registration->payments()->where('status', 'paid')->exists()) {
            throw new BusinessRuleException('Tu inscripción tiene pagos registrados: para cancelarla habla con el club.');
        }

        return $this->withdraw($registration, 'Cancelada por '.$player->name);
    }

    /**
     * Asigna pareja a una inscripción de alguien que buscaba pareja.
     * Si el compañero también estaba inscrito solo, buscando pareja, se juntan ambas inscripciones.
     */
    public function setPartner(TournamentRegistration $registration, User $partner): TournamentRegistration
    {
        $category = $registration->category;
        if ($category->isIndividual()) {
            throw new BusinessRuleException('En esta categoría se juega de forma individual.');
        }
        if ($registration->player2_id) {
            throw new BusinessRuleException('Esta inscripción ya tiene pareja.');
        }
        if (! $registration->isActive() && $registration->status !== RegistrationStatus::Waitlist) {
            throw new BusinessRuleException('Esta inscripción ya no está vigente.');
        }
        if ($category->matches()->exists()) {
            throw new BusinessRuleException('El cuadro de esta categoría ya fue sorteado.');
        }
        if ($partner->id === $registration->player1_id) {
            throw new BusinessRuleException('Los dos integrantes de la pareja deben ser distintos.');
        }
        $this->sanctions->assertCanCompete($partner, $category->club_id);
        $this->assertGender($category, $partner);
        app(EligibilityService::class)->assertEligible($category, $registration->player1, $partner);

        $other = TournamentRegistration::withoutGlobalScopes()->where('tournament_category_id', $category->id)
            ->where('id', '!=', $registration->id)->whereIn('status', ['pending', 'confirmed', 'waitlist'])
            ->where(fn ($q) => $q->where('player1_id', $partner->id)->orWhere('player2_id', $partner->id))->first();
        if ($other && ! ($other->looking_for_partner && ! $other->player2_id)) {
            throw new BusinessRuleException("{$partner->name} ya está inscrito en esta categoría.");
        }

        DB::transaction(function () use ($registration, $partner, $other) {
            $data = ['player2_id' => $partner->id, 'looking_for_partner' => false];
            if ($other) {
                // Se suman pagos y valores, como al armar parejas automáticamente.
                $data += ['paid' => $registration->paid + $other->paid, 'price' => $registration->price + $other->price,
                    'discount' => $registration->discount + $other->discount];
                $other->payments()->update(['payable_id' => $registration->id]);
                $other->delete();
            }
            $registration->update($data);
        });
        AuditLog::record('registration.partner', $registration, 'Pareja asignada: '.$registration->fresh()->fullName());

        return $registration->refresh();
    }

    /**
     * Arma parejas con quienes marcaron «busco pareja».
     * balanced = true: junta al de más ranking con el de menos; false: junta niveles parecidos.
     *
     * @return array<int, array{0: string, 1: string}> parejas formadas (nombres)
     */
    public function pairSingles(TournamentCategory $category, bool $balanced = false, ?User $actor = null): array
    {
        $singles = TournamentRegistration::withoutGlobalScopes()->with('player1')
            ->where('tournament_category_id', $category->id)
            ->where('looking_for_partner', true)->whereNull('player2_id')
            ->whereIn('status', ['pending', 'confirmed'])->get();

        if ($singles->count() < 2) {
            throw new BusinessRuleException('Se necesitan al menos dos jugadores que busquen pareja.');
        }

        $points = $this->ranking->pointsFor($category->club_id, $singles->pluck('player1_id')->all(), $category->level, null);
        $sorted = $singles->shuffle()->sortByDesc(fn ($r) => $points[$r->player1_id] ?? 0)->values();

        // Se recorre la lista: cada jugador toma al compañero que le corresponde (el último en «equilibradas», el siguiente
        // en «niveles parecidos»); si esa pareja no cumple la categoría, prueba con el siguiente candidato. Quien no
        // encuentra pareja válida queda esperando y se avisa.
        $eligibility = app(EligibilityService::class);
        $pairs = [];
        $this->skipped = [];
        $pool = $sorted->values()->all();
        while (count($pool) >= 2) {
            $a = array_shift($pool);
            $candidates = $balanced ? array_reverse(array_keys($pool)) : array_keys($pool);
            $match = null;
            foreach ($candidates as $k) {
                if (! $eligibility->check($category, $a->player1, $pool[$k]->player1)) {
                    $match = $k;
                    break;
                }
            }
            if ($match === null) {
                $this->skipped[] = $a->player1->name;

                continue;
            }
            $pairs[] = [$a, $pool[$match]];
            array_splice($pool, $match, 1);
        }
        if (! $pairs) {
            throw new BusinessRuleException('No se pudo armar ninguna pareja que cumpla la categoría '.$category->level.'. Revisa las categorías de: '.implode(', ', $this->skipped).'.');
        }

        $result = [];
        DB::transaction(function () use ($pairs, &$result) {
            foreach ($pairs as [$a, $b]) {
                $a->update(['player2_id' => $b->player1_id, 'looking_for_partner' => false, 'paid' => $a->paid + $b->paid, 'price' => $a->price + $b->price,
                    'discount' => $a->discount + $b->discount]);
                $b->payments()->update(['payable_id' => $a->id]);
                $b->delete();
                $result[] = [$a->player1->name, $a->fresh()->player2->name];
            }
        });

        Draw::create([
            'club_id' => $category->club_id,
            'tournament_category_id' => $category->id,
            'type' => 'pairs',
            'result' => ['balanced' => $balanced, 'pairs' => $result, 'skipped' => $this->skipped],
            'performed_by' => $actor?->id,
            'published_at' => now(),
        ]);

        return $result;
    }

    protected function assertGender(TournamentCategory $category, User $player): void
    {
        if (! $player->gender) {
            return;
        }
        $ok = match ($category->gender) {
            CategoryGender::Male => $player->gender === 'male',
            CategoryGender::Female => $player->gender === 'female',
            default => true,
        };
        if (! $ok) {
            throw new BusinessRuleException("{$player->name} no cumple el género de la categoría ({$category->gender->getLabel()}).");
        }
    }
}
