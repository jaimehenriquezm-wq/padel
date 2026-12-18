<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\InterclubMatch;
use App\Models\Tournament;
use App\Services\InterclubService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Partidos de un interclub cargados a mano y sus resultados. */
class InterclubController extends Controller
{
    public function __construct(protected InterclubService $interclub) {}

    public function store(Request $request, Tournament $tournament)
    {
        $this->interclub->add($tournament, $this->validated($request));

        return back()->with('success', 'Partido agregado.');
    }

    public function update(Request $request, InterclubMatch $match)
    {
        $this->interclub->update($match, $this->validated($request));

        return back()->with('success', 'Partido actualizado.');
    }

    public function result(Request $request, InterclubMatch $match)
    {
        $data = $request->validate([
            'score' => ['nullable', 'string', 'max:60'],
            'winner' => ['nullable', Rule::in([InterclubMatch::US, InterclubMatch::THEM])],
        ]);
        $this->interclub->record($match, $data['score'] ?? null, $data['winner'] ?? null);

        return back()->with('success', 'Resultado guardado.');
    }

    public function destroy(InterclubMatch $match)
    {
        $this->interclub->remove($match);

        return back()->with('success', 'Partido eliminado.');
    }

    protected function validated(Request $request): array
    {
        return $request->validate([
            'category_id' => ['nullable', 'integer'],
            'registration_id' => ['nullable', 'integer'],
            'our_names' => ['nullable', 'string', 'max:160'],
            'rival_names' => ['required', 'string', 'max:160'],
            'scheduled_at' => ['nullable', 'date'],
            'court' => ['nullable', 'string', 'max:60'],
        ], ['rival_names.required' => 'Escribe los nombres de la pareja rival.']);
    }
}
