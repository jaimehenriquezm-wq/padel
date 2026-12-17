<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\Club;
use App\Models\Court;
use App\Models\Tournament;
use App\Services\PartnerClubService;
use App\Support\CurrentClub;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Clubes externos cuyos campeonatos organiza este club. Solo para el dueño. */
class PartnerClubController extends Controller
{
    public function __construct(protected CurrentClub $current, protected PartnerClubService $partners) {}

    public function index(Request $request)
    {
        $club = $this->current->get();
        abort_unless($this->partners->canOrganize($club, $request->user()), 403);

        $partners = $club->partnerClubs()->orderBy('name')->get();
        $counts = Tournament::withoutGlobalScopes()->whereIn('club_id', $partners->pluck('id'))
            ->selectRaw("club_id, COUNT(*) as total, SUM(CASE WHEN status IN ('registration','in_progress') THEN 1 ELSE 0 END) as active")
            ->groupBy('club_id')->get()->keyBy('club_id');

        return Inertia::render('admin/partner-clubs/index', [
            'partners' => $partners->map(fn (Club $c) => [
                'id' => $c->id, 'name' => $c->name, 'slug' => $c->slug, 'city' => $c->city, 'logo' => $c->logoUrl(), 'color' => $c->primary_color,
                'courts' => Court::withoutGlobalScopes()->where('club_id', $c->id)->whereNull('tournament_id')->whereNull('deleted_at')->count(),
                'tournaments' => (int) ($counts[$c->id]->total ?? 0),
                'active_tournaments' => (int) ($counts[$c->id]->active ?? 0),
                'admin_url' => route('admin.tournaments.index', ['club' => $c->slug]),
                'public_url' => route('club.home', ['club' => $c->slug]),
            ])->values(),
            'domain' => config('padelea.domain'),
        ]);
    }

    public function store(Request $request)
    {
        $club = $this->current->get();
        abort_unless($this->partners->canOrganize($club, $request->user()), 403);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'slug' => ['required', 'string', 'max:40', 'regex:/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/', Rule::notIn(Club::RESERVED_SLUGS)],
            'city' => ['nullable', 'string', 'max:80'],
            'commune' => ['nullable', 'string', 'max:80'],
            'address' => ['nullable', 'string', 'max:160'],
            'phone' => ['nullable', 'string', 'max:30'],
            'courts' => ['required', 'integer', 'min:1', 'max:30'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'contact_email' => ['nullable', 'email', 'max:160'],
        ], ['slug.regex' => 'Usa solo minúsculas, números y guiones.', 'slug.not_in' => 'Esa dirección está reservada. Elige otra.']);

        $partner = $this->partners->create($club, $request->user(), $data);

        return back()->with('success', "Listo: {$partner->name} ya está en Padelea. Entra a su panel para crear su primer torneo.");
    }
}
