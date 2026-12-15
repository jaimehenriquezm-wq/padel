<?php

namespace App\Services;

use App\Enums\CoachPayMode;
use App\Enums\ExpenseCategory;
use App\Enums\PaymentMethod;
use App\Enums\SettlementStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\CoachProfile;
use App\Models\CoachSettlement;
use App\Models\Expense;
use App\Models\Reservation;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Calcula y paga lo que se le debe a cada profesor por las clases dictadas en un período. */
class CoachSettlementService
{
    /** Clases que cuentan para el pago: jugadas, o no-show del alumno (el profesor igual fue). */
    public function classesFor(Club $club, int $coachId, CarbonImmutable $from, CarbonImmutable $to)
    {
        return Reservation::withoutGlobalScopes()->with(['court', 'user'])
            ->where('club_id', $club->id)->where('coach_id', $coachId)
            ->whereIn('status', ['played', 'no_show', 'confirmed', 'pending'])
            ->where('starts_at', '>=', $from->startOfDay())->where('starts_at', '<=', $to->endOfDay())
            ->where('ends_at', '<=', now())
            ->orderBy('starts_at')->get();
    }

    public function preview(Club $club, int $coachId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $classes = $this->classesFor($club, $coachId, $from, $to);
        $profile = CoachProfile::withoutGlobalScopes()->where('club_id', $club->id)->where('user_id', $coachId)->first();
        $days = $classes->map(fn ($r) => $r->starts_at->format('Y-m-d'))->unique()->count();
        $amount = $profile?->pay_mode === CoachPayMode::PerDay
            ? $days * (int) $profile->rate
            : (int) $classes->sum('coach_amount');

        return [
            'days' => $days,
            'classes' => $classes,
            'count' => $classes->count(),
            'hours' => round($classes->sum(fn ($r) => $r->minutes()) / 60, 2),
            'amount' => $amount,
            'charged' => (int) $classes->sum('total'),
        ];
    }

    public function generate(Club $club, User $coach, CarbonImmutable $from, CarbonImmutable $to, int $adjustments = 0, ?string $note = null): CoachSettlement
    {
        $overlap = CoachSettlement::withoutGlobalScopes()->where('club_id', $club->id)->where('coach_id', $coach->id)
            ->where('period_start', '<=', $to)->where('period_end', '>=', $from)->exists();
        if ($overlap) {
            throw new BusinessRuleException('Ya existe una liquidación de este profesor que se cruza con ese período.');
        }
        $p = $this->preview($club, $coach->id, $from, $to);
        if ($adjustments !== 0 && blank($note)) {
            throw new BusinessRuleException('Los ajustes necesitan un motivo.');
        }

        return CoachSettlement::create([
            'club_id' => $club->id,
            'coach_id' => $coach->id,
            'period_start' => $from,
            'period_end' => $to,
            'hours' => $p['hours'],
            'classes_count' => $p['count'],
            'amount' => $p['amount'],
            'adjustments' => $adjustments,
            'adjustments_note' => $note,
            'total' => max(0, $p['amount'] + $adjustments),
            'status' => SettlementStatus::Draft,
        ]);
    }

    /** Elimina una liquidación en borrador; las pagadas quedan como registro del egreso. */
    public function delete(CoachSettlement $settlement): void
    {
        if ($settlement->status !== SettlementStatus::Draft) {
            throw new BusinessRuleException('Solo se pueden eliminar liquidaciones en borrador; esta ya está pagada.');
        }
        AuditLog::record('settlement.deleted', $settlement, 'Liquidación en borrador eliminada: '.$settlement->coach?->name.' '
            .$settlement->period_start->format('d/m').'–'.$settlement->period_end->format('d/m/Y'));
        $settlement->delete();
    }

    /**
     * Recalcula lo del profesor en sus clases no cubiertas por una liquidación pagada (tras cambiar su tarifa).
     *
     * @return int clases cuyo monto cambió
     */
    public function recomputeUnsettled(Club $club, int $coachId): int
    {
        $profile = CoachProfile::withoutGlobalScopes()->where('club_id', $club->id)->where('user_id', $coachId)->first();
        if (! $profile) {
            return 0;
        }
        $paid = CoachSettlement::withoutGlobalScopes()->where('club_id', $club->id)->where('coach_id', $coachId)
            ->where('status', SettlementStatus::Paid->value)->get(['period_start', 'period_end']);

        $changed = 0;
        Reservation::withoutGlobalScopes()->where('club_id', $club->id)->where('coach_id', $coachId)
            ->whereNotIn('status', ['cancelled', 'late_cancelled'])->orderBy('id')
            ->each(function (Reservation $r) use ($profile, $paid, &$changed) {
                $day = $r->starts_at->toDateString();
                if ($paid->contains(fn ($s) => $day >= $s->period_start->toDateString() && $day <= $s->period_end->toDateString())) {
                    return;
                }
                $amount = $profile->amountFor($r->minutes(), (int) $r->total);
                if ((int) $r->coach_amount !== $amount) {
                    $r->update(['coach_amount' => $amount]);
                    $changed++;
                }
            });

        return $changed;
    }

    /** Marca la liquidación como pagada y registra el egreso. */
    public function pay(CoachSettlement $settlement, PaymentMethod|string $method, ?User $by = null): CoachSettlement
    {
        if ($settlement->status === SettlementStatus::Paid) {
            throw new BusinessRuleException('Esta liquidación ya está pagada.');
        }
        $method = $method instanceof PaymentMethod ? $method : PaymentMethod::from($method);

        return DB::transaction(function () use ($settlement, $method, $by) {
            $settlement->update([
                'status' => SettlementStatus::Paid,
                'paid_at' => now(),
                'payment_method' => $method,
                'paid_by' => $by?->id ?? auth()->id(),
            ]);
            Expense::create([
                'club_id' => $settlement->club_id,
                'category' => ExpenseCategory::Coaches,
                'description' => 'Liquidación '.$settlement->coach->name.' '.$settlement->period_start->format('d/m').'–'.$settlement->period_end->format('d/m/Y'),
                'amount' => $settlement->total,
                'method' => $method,
                'spent_on' => today(),
                'cash_register_id' => $method === PaymentMethod::Cash ? app(PaymentService::class)->openRegister($settlement->club_id)?->id : null,
                'coach_settlement_id' => $settlement->id,
                'created_by' => $by?->id ?? auth()->id(),
            ]);

            return $settlement;
        });
    }
}
