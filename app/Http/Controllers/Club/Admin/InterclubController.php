<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\InterclubMatch;
use App\Models\InterclubPair;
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

    public function storePairs(Request $request, Tournament $tournament)
    {
        $data = $request->validate([
            'category_id' => ['required', 'integer'],
            'team_id' => ['required', 'integer'],
            'count' => ['nullable', 'integer', 'min:1', 'max:30'],
            'names' => ['nullable', 'array', 'max:30'],
            'names.*' => ['nullable', 'string', 'max:160'],
        ]);
        $team = InterclubTeam::where('tournament_id', $tournament->id)->findOrFail($data['team_id']);
        $this->interclub->addPairs($tournament, (int) $data['category_id'], $team, (int) ($data['count'] ?? 1), $data['names'] ?? []);

        return back()->with('success', 'Parejas agregadas.');
    }

    public function updatePair(Request $request, InterclubPair $pair)
    {
        $data = $request->validate(['names' => ['nullable', 'string', 'max:160']]);
        $this->interclub->updatePair($pair, $data['names'] ?? null);

        return back()->with('success', 'Pareja actualizada.');
    }

    public function linkPair(Request $request, InterclubPair $pair)
    {
        $data = $request->validate(['registration_id' => ['required', 'integer']]);
        $this->interclub->linkPair($pair, (int) $data['registration_id']);

        return back()->with('success', 'Pareja vinculada con la nómina.');
    }

    /** Fixture pegado: una línea por partido (hora | cancha | categoría | pareja | pareja rival). */
    public function import(Request $request, Tournament $tournament)
    {
        $data = $request->validate([
            'text' => ['required', 'string', 'max:30000'],
            'team1_id' => ['required', 'integer'],
            'team2_id' => ['required', 'integer', 'different:team1_id'],
            'date' => ['nullable', 'date'],
        ], ['text.required' => 'Pega el fixture.', 'team2_id.different' => 'Elige dos equipos distintos.']);
        $stats = $this->interclub->importFixture($tournament, $data['text'], (int) $data['team1_id'], (int) $data['team2_id'], $data['date'] ?? null);

        return back()->with('success', "Fixture cargado: {$stats['matches']} partidos"
            .($stats['pairs'] ? ", {$stats['pairs']} parejas nuevas" : '')
            .($stats['categories'] ? ", {$stats['categories']} categorías nuevas" : '').'.');
    }

    public function destroyPair(InterclubPair $pair)
    {
        $this->interclub->removePair($pair);

        return back()->with('success', 'Pareja quitada.');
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
            'pair1_id' => ['nullable', 'integer'],
            'pair2_id' => ['nullable', 'integer', 'different:pair1_id'],
            'team1_id' => ['required_without:pair1_id', 'nullable', 'integer'],
            'team2_id' => ['required_without:pair2_id', 'nullable', 'integer'],
            'team1_registration_id' => ['nullable', 'integer'],
            'team2_registration_id' => ['nullable', 'integer'],
            'team1_names' => ['nullable', 'string', 'max:160'],
            'team2_names' => ['nullable', 'string', 'max:160'],
            'scheduled_at' => ['nullable', 'date'],
            'court' => ['nullable', 'string', 'max:60'],
        ], ['team1_id.required' => 'Elige los dos equipos.', 'team2_id.required' => 'Elige los dos equipos.', 'pair2_id.different' => 'Elige dos parejas distintas.', 'team1_id.required_without' => 'Elige la pareja de cada equipo.', 'team2_id.required_without' => 'Elige la pareja de cada equipo.']);
    }
}
