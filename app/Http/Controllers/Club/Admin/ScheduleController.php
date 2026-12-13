<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\BlockReason;
use App\Http\Controllers\Controller;
use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\OpeningHour;
use App\Models\Reservation;
use App\Models\SpecialDay;
use App\Support\CurrentClub;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ScheduleController extends Controller
{
    public function storeBlock(Request $request)
    {
        $data = $request->validate([
            'court_ids' => ['required', 'array', 'min:1'],
            'court_ids.*' => ['integer'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'reason' => ['required', Rule::enum(BlockReason::class)],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        foreach (Court::whereIn('id', $data['court_ids'])->get() as $court) {
            $clash = Reservation::where('court_id', $court->id)->blocking()->overlapping($data['starts_at'], $data['ends_at'])->count();
            if ($clash) {
                return back()->with('error', "La cancha {$court->name} tiene {$clash} reserva(s) en ese horario. Muévelas o cancélalas primero.");
            }
            CourtBlock::create(['court_id' => $court->id, 'starts_at' => $data['starts_at'], 'ends_at' => $data['ends_at'],
                'reason' => $data['reason'], 'notes' => $data['notes'] ?? null, 'created_by' => $request->user()->id]);
        }

        return back()->with('success', 'Bloqueo creado.');
    }

    public function destroyBlock(CourtBlock $block)
    {
        if ($block->tournament_id) {
            return back()->with('error', 'Este bloqueo pertenece a un torneo; cámbialo desde la programación del torneo.');
        }
        $block->delete();

        return back()->with('success', 'Bloqueo eliminado.');
    }

    public function updateHours(Request $request, CurrentClub $current)
    {
        $data = $request->validate([
            'hours' => ['required', 'array', 'size:7'],
            'hours.*.weekday' => ['required', 'integer', 'between:1,7'],
            'hours.*.closed' => ['boolean'],
            'hours.*.opens_at' => ['nullable', 'date_format:H:i'],
            'hours.*.closes_at' => ['nullable', 'date_format:H:i'],
        ]);
        foreach ($data['hours'] as $h) {
            OpeningHour::updateOrCreate(['club_id' => $current->id(), 'weekday' => $h['weekday']], [
                'closed' => (bool) ($h['closed'] ?? false), 'opens_at' => $h['opens_at'] ?? null, 'closes_at' => $h['closes_at'] ?? null,
            ]);
        }

        return back()->with('success', 'Horario actualizado.');
    }

    public function storeSpecialDay(Request $request, CurrentClub $current)
    {
        $data = $request->validate([
            'date' => ['required', 'date'],
            'name' => ['nullable', 'string', 'max:120'],
            'closed' => ['boolean'],
            'opens_at' => ['nullable', 'date_format:H:i'],
            'closes_at' => ['nullable', 'date_format:H:i'],
        ]);
        SpecialDay::updateOrCreate(['club_id' => $current->id(), 'date' => CarbonImmutable::parse($data['date'])->toDateString()], $data);

        return back()->with('success', 'Día especial guardado.');
    }

    public function destroySpecialDay(SpecialDay $specialDay)
    {
        $specialDay->delete();

        return back()->with('success', 'Día especial eliminado.');
    }
}
