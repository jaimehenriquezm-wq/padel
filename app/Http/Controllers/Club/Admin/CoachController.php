<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\CoachPayMode;
use App\Enums\PaymentMethod;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\ClassGroup;
use App\Models\CoachProfile;
use App\Models\CoachSettlement;
use App\Models\Court;
use App\Models\User;
use App\Services\CoachSettlementService;
use App\Services\ReservationService;
use App\Support\CurrentClub;
use App\Support\Money;
use App\Support\SafeDate;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Inertia\Inertia;

/** Profesores: modalidad de pago, clases, grupos/escuelas y liquidaciones. */
class CoachController extends Controller
{
    public function __construct(protected CurrentClub $current) {}

    public function index(Request $request, CoachSettlementService $settlements)
    {
        $club = $this->current->get();
        $from = SafeDate::parse($request->query('desde'), today()->startOfMonth()->toDateString());
        $to = SafeDate::parse($request->query('hasta'));
        if ($from->gt($to)) {
            [$from, $to] = [$to, $from];
        }
        $coaches = $club->usersWithRole(Role::Coach)->orderBy('name')->get();

        return Inertia::render('admin/coaches/index', [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'coaches' => $coaches->map(function (User $u) use ($club, $from, $to, $settlements) {
                $profile = CoachProfile::where('user_id', $u->id)->first();
                $p = $settlements->preview($club, $u->id, $from, $to);

                return [
                    'id' => $u->id, 'name' => $u->name, 'photo' => $u->photoUrl(), 'phone' => $u->phone, 'email' => $u->email,
                    'profile' => $profile ? ['pay_mode' => $profile->pay_mode->value, 'pay_mode_label' => $profile->pay_mode->getLabel(),
                        'rate' => $profile->rate, 'percentage' => $profile->percentage, 'class_price' => $profile->class_price,
                        'bank_details' => $profile->bank_details, 'active' => $profile->active] : null,
                    'period' => ['classes' => $p['count'], 'hours' => $p['hours'], 'days' => $p['days'], 'amount' => $p['amount'], 'charged' => $p['charged']],
                ];
            }),
            'groups' => ClassGroup::with(['coach', 'court', 'students'])->where('active', true)->orderBy('weekday')->orderBy('start_time')->get()->map(fn ($g) => [
                'id' => $g->id, 'name' => $g->name, 'level' => $g->level, 'coach' => $g->coach?->name, 'court' => $g->court?->name,
                'weekday' => $g->weekday, 'start_time' => substr($g->start_time, 0, 5), 'duration_minutes' => $g->duration_minutes,
                'students' => $g->students->map(fn ($s) => ['id' => $s->id, 'name' => $s->name]), 'capacity' => $g->capacity,
                'price_per_session' => $g->price_per_session, 'starts_on' => $g->starts_on->format('d/m/Y'), 'ends_on' => $g->ends_on?->format('d/m/Y'),
            ]),
            'settlements' => CoachSettlement::with(['coach', 'payer'])->latest('period_end')->limit(30)->get()->map(fn ($s) => [
                'id' => $s->id, 'coach' => $s->coach->name, 'period' => $s->period_start->format('d/m').' – '.$s->period_end->format('d/m/Y'),
                'hours' => $s->hours, 'classes' => $s->classes_count, 'amount' => $s->amount, 'adjustments' => $s->adjustments,
                'adjustments_note' => $s->adjustments_note, 'total' => $s->total, 'status' => $s->status->value, 'status_label' => $s->status->getLabel(),
                'paid_at' => $s->paid_at?->format('d/m/Y'), 'method' => $s->payment_method?->getLabel(), 'paid_by' => $s->payer?->name,
            ]),
            'pay_modes' => CoachPayMode::options(),
            'courts' => Court::active()->ordered()->get(['id', 'name']),
            'methods' => collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values(),
        ]);
    }

    public function updateProfile(Request $request, User $user, CoachSettlementService $settlements)
    {
        abort_unless($user->hasRole(Role::Coach, $this->current->get()), 404);
        $data = $request->validate([
            'pay_mode' => ['required', Rule::enum(CoachPayMode::class)],
            'rate' => ['nullable', 'integer', 'min:0'],
            'percentage' => ['nullable', 'numeric', 'between:0,100'],
            'class_price' => ['nullable', 'integer', 'min:0'],
            'bank_details' => ['nullable', 'string', 'max:500'],
            'active' => ['boolean'],
        ]);
        $data['rate'] = (int) ($data['rate'] ?? 0);
        $data['class_price'] = (int) ($data['class_price'] ?? 0);
        $n = DB::transaction(function () use ($data, $user, $settlements) {
            CoachProfile::updateOrCreate(['club_id' => $this->current->id(), 'user_id' => $user->id], $data);

            // Las clases aún no liquidadas (pagadas) se recalculan con la nueva tarifa.
            return $settlements->recomputeUnsettled($this->current->get(), $user->id);
        });

        return back()->with('success', 'Tarifa del profesor actualizada'.($n ? " y recalculadas {$n} ".($n === 1 ? 'clase' : 'clases').' sin liquidar' : '').'.');
    }

    /** Crea un grupo/escuela y genera sus clases semanales como reservas con profesor. */
    public function storeGroup(Request $request, ReservationService $reservations)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'level' => ['nullable', 'string', 'max:60'],
            'coach_id' => ['required', 'integer', $this->member()],
            'court_id' => ['required', 'integer'],
            'weekday' => ['required', 'integer', 'between:1,7'],
            'start_time' => ['required', 'date_format:H:i'],
            'duration_minutes' => ['required', 'integer', 'min:30'],
            'starts_on' => ['required', 'date'],
            'ends_on' => ['required', 'date', 'after_or_equal:starts_on'],
            'price_per_session' => ['nullable', 'integer', 'min:0'],
            'capacity' => ['nullable', 'integer', 'min:1', 'max:12'],
            'student_ids' => ['array'],
            'student_ids.*' => ['integer', $this->member()],
        ], ['coach_id.exists' => 'El profesor no pertenece al club.', 'student_ids.*.exists' => 'Uno de los alumnos no pertenece al club.']);
        $club = $this->current->get();
        if (! User::find($data['coach_id'])?->hasRole(Role::Coach, $club)) {
            throw new BusinessRuleException('La persona elegida no es profesor del club.');
        }
        $group = ClassGroup::create(collect($data)->except('student_ids')->all() + ['price_per_session' => (int) ($data['price_per_session'] ?? 0)]);
        $group->students()->sync($data['student_ids'] ?? []);

        $created = 0;
        $skipped = 0;
        $date = CarbonImmutable::parse($data['starts_on']);
        while ($date->isoWeekday() !== (int) $data['weekday']) {
            $date = $date->addDay();
        }
        for (; $date->lte(CarbonImmutable::parse($data['ends_on'])); $date = $date->addWeek()) {
            try {
                $reservations->create($club, [
                    'court_id' => $data['court_id'], 'starts_at' => $date->setTimeFromTimeString($data['start_time']),
                    'minutes' => $data['duration_minutes'], 'guest_name' => $group->name, 'type' => 'class',
                    'coach_id' => $data['coach_id'], 'price' => (int) ($data['price_per_session'] ?? 0), 'class_group_id' => $group->id,
                    'participants' => array_map(fn ($id) => ['user_id' => $id], $data['student_ids'] ?? []),
                ], $request->user());
                $created++;
            } catch (BusinessRuleException) {
                $skipped++;
            }
        }

        return back()->with('success', "Grupo creado con {$created} clases".($skipped ? " ({$skipped} fechas con choque se saltaron)" : '').'.');
    }

    public function generate(Request $request, CoachSettlementService $service)
    {
        $data = $request->validate([
            'coach_id' => ['required', 'integer', $this->member()],
            'period_start' => ['required', 'date'],
            'period_end' => ['required', 'date', 'after_or_equal:period_start'],
            'adjustments' => ['nullable', 'integer'],
            'adjustments_note' => ['nullable', 'string', 'max:255'],
        ]);
        $s = $service->generate($this->current->get(), User::findOrFail($data['coach_id']), CarbonImmutable::parse($data['period_start']),
            CarbonImmutable::parse($data['period_end']), (int) ($data['adjustments'] ?? 0), $data['adjustments_note'] ?? null);

        return back()->with('success', 'Liquidación generada por '.Money::clp($s->total).'.');
    }

    public function pay(Request $request, CoachSettlement $settlement, CoachSettlementService $service)
    {
        $data = $request->validate(['method' => ['required', Rule::enum(PaymentMethod::class)]]);
        $service->pay($settlement, $data['method'], $request->user());

        return back()->with('success', 'Liquidación pagada y registrada como gasto.');
    }

    /** Elimina una liquidación en borrador (para corregirla y generarla de nuevo). */
    public function destroySettlement(CoachSettlement $settlement, CoachSettlementService $service)
    {
        $service->delete($settlement);

        return back()->with('success', 'Liquidación en borrador eliminada. Puedes generarla de nuevo.');
    }

    protected function member(): Exists
    {
        return Rule::exists('club_user', 'user_id')->where('club_id', $this->current->id());
    }
}
