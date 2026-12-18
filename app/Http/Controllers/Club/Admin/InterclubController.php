<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\InterclubMatch;
use App\Models\InterclubTeam;
use App\Models\Tournament;
use App\Services\InterclubService;
use Illuminate\Http\Request;

/** Interclub: equipos, partidos cargados a mano y resultados. */
class InterclubController extends Controller
{
    public function __construct(protected InterclubService $interclub) {}

    public function storeTeam(Request $request, Tournament $tournament)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:120']], ['name.required' => 'Escribe el nombre del equipo.']);
        $this->interclub->addTeam($tournament, $data['name']);

        return back()->with('success', 'Equipo agregado.');
    }

    public function updateTeam(Request $request, InterclubTeam $team)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:120']]);
        $this->interclub->renameTeam($team, $data['name']);

        return back()->with('success', 'Equipo actualizado.');
    }

    public function destroyTeam(InterclubTeam $team)
    {
        $this->interclub->removeTeam($team);

        return back()->with('success', 'Equipo quitado.');
    }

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
            'winner' => ['nullable', 'integer', 'in:1,2'],
        ]);
        $this->interclub->record($match, $data['score'] ?? null, isset($data['winner']) ? (int) $data['winner'] : null);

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
            'label' => ['nullable', 'string', 'max:60'],
            'team1_id' => ['required', 'integer'],
            'team2_id' => ['required', 'integer', 'different:team1_id'],
            'team1_registration_id' => ['nullable', 'integer'],
            'team2_registration_id' => ['nullable', 'integer'],
            'team1_names' => ['nullable', 'string', 'max:160'],
            'team2_names' => ['nullable', 'string', 'max:160'],
            'scheduled_at' => ['nullable', 'date'],
            'court' => ['nullable', 'string', 'max:60'],
        ], ['team1_id.required' => 'Elige los dos equipos.', 'team2_id.required' => 'Elige los dos equipos.', 'team2_id.different' => 'Un partido es entre dos equipos distintos.']);
    }
}
