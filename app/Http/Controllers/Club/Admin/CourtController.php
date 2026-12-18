<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\CourtStatus;
use App\Enums\WallType;
use App\Http\Controllers\Controller;
use App\Models\Court;
use App\Models\OpeningHour;
use App\Models\Rate;
use App\Models\SpecialDay;
use App\Support\CurrentClub;
use App\Support\Present;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Canchas, tarifas y horario del club. */
class CourtController extends Controller
{
    public function index()
    {
        return Inertia::render('admin/courts/index', [
            'courts' => Court::ordered()->get()->map(fn ($c) => Present::court($c)),
            'rates' => Rate::with('court')->orderBy('starts_at')->get()->map(fn ($r) => [
                'id' => $r->id, 'name' => $r->name, 'court_id' => $r->court_id, 'court' => $r->court?->name ?? 'Todas',
                'weekdays' => array_map('intval', $r->weekdays), 'starts_at' => substr($r->starts_at, 0, 5), 'ends_at' => substr($r->ends_at, 0, 5),
                'duration_minutes' => $r->duration_minutes, 'price' => $r->price, 'member_price' => $r->member_price,
                'valid_from' => $r->valid_from?->format('Y-m-d'), 'valid_until' => $r->valid_until?->format('Y-m-d'), 'active' => $r->active,
            ]),
            'hours' => collect(range(1, 7))->map(function ($wd) {
                $h = OpeningHour::where('weekday', $wd)->first();

                return ['weekday' => $wd, 'label' => OpeningHour::WEEKDAYS[$wd], 'closed' => (bool) $h?->closed,
                    'opens_at' => $h?->opens_at ? substr($h->opens_at, 0, 5) : '08:00', 'closes_at' => $h?->closes_at ? substr($h->closes_at, 0, 5) : '23:00'];
            }),
            'special_days' => SpecialDay::whereDate('date', '>=', today()->subDays(7))->orderBy('date')->get()->map(fn ($d) => [
                'id' => $d->id, 'date' => $d->date->format('Y-m-d'), 'label' => $d->date->translatedFormat('D j M Y'), 'name' => $d->name,
                'closed' => $d->closed, 'opens_at' => $d->opens_at ? substr($d->opens_at, 0, 5) : null, 'closes_at' => $d->closes_at ? substr($d->closes_at, 0, 5) : null,
            ]),
            'statuses' => CourtStatus::options(),
            'wall_types' => WallType::options(),
        ]);
    }

    public function store(Request $request)
    {
        Court::create($this->validated($request));

        return back()->with('success', 'Cancha creada.');
    }

    public function update(Request $request, Court $court)
    {
        $court->update($this->validated($request));

        return back()->with('success', 'Cancha actualizada.');
    }

    public function storeRate(Request $request)
    {
        Rate::create($this->validatedRate($request));

        return back()->with('success', 'Tarifa creada.');
    }

    /** Crea de una vez las tres tarifas típicas: AM y PM de lunes a viernes, y fin de semana. */
    public function storeRatePresets(Request $request)
    {
        $d = $request->validate([
            'opens' => ['required', 'date_format:H:i'],
            'split' => ['required', 'date_format:H:i', 'after:opens'],
            'closes' => ['required', 'date_format:H:i', 'after:split'],
            'duration_minutes' => ['required', 'integer', Rule::in([60, 90, 120])],
            'am_price' => ['required', 'integer', 'min:0'],
            'pm_price' => ['required', 'integer', 'min:0'],
            'weekend_price' => ['required', 'integer', 'min:0'],
        ], ['split.after' => 'El cambio a PM debe ser después de la apertura.', 'closes.after' => 'El cierre debe ser después del cambio a PM.']);
        $base = ['club_id' => app(CurrentClub::class)->id(), 'duration_minutes' => $d['duration_minutes'], 'active' => true];
        Rate::create($base + ['name' => 'Horario AM', 'weekdays' => [1, 2, 3, 4, 5], 'starts_at' => $d['opens'], 'ends_at' => $d['split'], 'price' => $d['am_price']]);
        Rate::create($base + ['name' => 'Horario PM', 'weekdays' => [1, 2, 3, 4, 5], 'starts_at' => $d['split'], 'ends_at' => $d['closes'], 'price' => $d['pm_price']]);
        Rate::create($base + ['name' => 'Fin de semana', 'weekdays' => [6, 7], 'starts_at' => $d['opens'], 'ends_at' => $d['closes'], 'price' => $d['weekend_price']]);

        return back()->with('success', 'Tarifas creadas: AM, PM y fin de semana.');
    }

    public function updateRate(Request $request, Rate $rate)
    {
        $rate->update($this->validatedRate($request));

        return back()->with('success', 'Tarifa actualizada.');
    }

    public function destroyRate(Rate $rate)
    {
        // No se borra para no alterar reportes antiguos: se desactiva y se le pone término.
        $rate->update(['active' => false, 'valid_until' => today()]);

        return back()->with('success', 'Tarifa desactivada.');
    }

    protected function validated(Request $request): array
    {
        $d = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'sort' => ['nullable', 'integer', 'min:0'],
            'indoor' => ['boolean'],
            'wall_type' => ['required', Rule::enum(WallType::class)],
            'is_single' => ['boolean'],
            'surface' => ['nullable', 'string', 'max:60'],
            'has_lighting' => ['boolean'],
            'lighting_surcharge' => ['nullable', 'integer', 'min:0'],
            'status' => ['required', Rule::enum(CourtStatus::class)],
            'durations' => ['required', 'array', 'min:1'],
            'durations.*' => ['integer', Rule::in([60, 90, 120])],
            'description' => ['nullable', 'string', 'max:500'],
        ]);
        $d['lighting_surcharge'] = (int) ($d['lighting_surcharge'] ?? 0);
        $d['sort'] = (int) ($d['sort'] ?? 0);

        return $d;
    }

    protected function validatedRate(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60'],
            // Sólo canchas propias del club (no las temporales de otros clubes que agrega un torneo).
            'court_id' => ['nullable', 'integer', Rule::exists('courts', 'id')->where('club_id', app(CurrentClub::class)->id())->whereNull('tournament_id')],
            'weekdays' => ['required', 'array', 'min:1'],
            'weekdays.*' => ['integer', 'between:1,7'],
            'starts_at' => ['required', 'date_format:H:i'],
            'ends_at' => ['required', 'date_format:H:i'],
            'duration_minutes' => ['required', 'integer', Rule::in([60, 90, 120])],
            'price' => ['required', 'integer', 'min:0'],
            'member_price' => ['nullable', 'integer', 'min:0'],
            'valid_from' => ['nullable', 'date'],
            'valid_until' => ['nullable', 'date'],
            'active' => ['boolean'],
        ]);
    }
}
