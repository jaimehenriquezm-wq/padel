<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\SanctionReason;
use App\Enums\SanctionScope;
use App\Enums\SanctionType;
use App\Http\Controllers\Controller;
use App\Models\Sanction;
use App\Models\User;
use App\Services\ReservationService;
use App\Services\SanctionService;
use App\Services\Tournament\RegistrationService;
use App\Support\CurrentClub;
use App\Support\Present;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Disciplina: amonestaciones y suspensiones por conducta. */
class SanctionController extends Controller
{
    public function __construct(protected CurrentClub $current) {}

    public function index(Request $request)
    {
        $filter = $request->query('estado', 'vigentes');
        $q = Sanction::with(['user', 'applier', 'lifter'])->latest();
        if ($filter === 'vigentes') {
            $q->activeBlocking();
        }

        return Inertia::render('admin/sanctions/index', [
            'sanctions' => $q->limit(200)->get()->map(fn ($s) => Present::sanction($s)),
            'filter' => $filter,
            'types' => SanctionType::options(),
            'scopes' => SanctionScope::options(),
            'reasons' => SanctionReason::options(),
        ]);
    }

    public function store(Request $request, SanctionService $service, ReservationService $reservations, RegistrationService $registrations)
    {
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'type' => ['required', Rule::enum(SanctionType::class)],
            'scope' => ['required', Rule::enum(SanctionScope::class)],
            'reason' => ['required', Rule::enum(SanctionReason::class)],
            'description' => ['required', 'string', 'max:2000'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'days' => ['nullable', 'integer', 'min:1', 'max:3650'],
            'cancel_bookings' => ['boolean'],
            'evidence' => ['nullable', 'file', 'max:5120'],
        ]);
        if ($data['type'] === 'temporary' && empty($data['ends_at']) && empty($data['days'])) {
            return back()->with('error', 'Una suspensión temporal necesita fecha de término o cantidad de días.');
        }
        $start = isset($data['starts_at']) ? CarbonImmutable::parse($data['starts_at']) : now();
        if (! empty($data['days'])) {
            $data['ends_at'] = $start->addDays((int) $data['days']);
        }
        if ($data['type'] !== 'temporary') {
            $data['ends_at'] = null;
        }
        if ($request->hasFile('evidence')) {
            $data['evidence_path'] = $request->file('evidence')->store('clubs/'.$this->current->id().'/sanciones', 'local');
        }
        $player = User::findOrFail($data['user_id']);
        abort_unless($player->membershipIn($this->current->get()), 404);
        $sanction = $service->apply($this->current->get(), $player, $data + ['starts_at' => $start], $request->user());

        $cancelled = 0;
        if (! empty($data['cancel_bookings']) && $sanction->isActive()) {
            $affected = $service->affectedBookings($sanction);
            foreach ($affected['reservations'] as $r) {
                $reservations->cancel($r, 'Sanción disciplinaria', waiveCharge: true);
                $cancelled++;
            }
            foreach ($affected['registrations'] as $reg) {
                $registrations->withdraw($reg, 'Sanción disciplinaria');
                $cancelled++;
            }
        }

        return back()->with('success', "Sanción registrada para {$player->name}.".($cancelled ? " Se cancelaron {$cancelled} reservas o inscripciones." : ''));
    }

    public function lift(Request $request, Sanction $sanction, SanctionService $service)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $service->lift($sanction, $data['reason'], $request->user());

        return back()->with('success', 'Sanción levantada.');
    }
}
