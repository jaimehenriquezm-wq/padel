<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\Permission;
use App\Http\Controllers\Controller;
use App\Models\ClubMembership;
use App\Models\ClubProfile;
use App\Services\ProfileService;
use App\Support\CurrentClub;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Perfiles de personal del club y sus permisos. */
class ProfileController extends Controller
{
    public function __construct(protected CurrentClub $current, protected ProfileService $profiles) {}

    public function index(Request $request)
    {
        $club = $this->current->get();
        $memberships = ClubMembership::with('user:id,name,email')->where('club_id', $club->id)->where('active', true)->get();

        return Inertia::render('admin/club/profiles', [
            'profiles' => $this->profiles->profiles($club)->map(fn (ClubProfile $p) => [
                'id' => $p->id, 'key' => $p->key, 'name' => $p->name, 'description' => $p->description,
                'permissions' => $p->is_locked ? Permission::all() : ($p->permissions ?? []),
                'is_system' => $p->is_system, 'is_locked' => $p->is_locked,
                'members' => $memberships->filter(fn ($m) => in_array($p->key, $m->roles ?? [], true))
                    ->map(fn ($m) => ['id' => $m->user_id, 'name' => $m->user?->name])->values(),
            ]),
            'catalog' => Permission::catalog($club->edition->permissions()),
            'mine' => $request->user()->permissionsIn($club),
        ]);
    }

    public function store(Request $request)
    {
        $profile = $this->profiles->save($this->current->get(), $this->validated($request), $request->user());

        return back()->with('success', "Perfil «{$profile->name}» creado.");
    }

    public function update(Request $request, ClubProfile $profile)
    {
        $this->profiles->save($this->current->get(), $this->validated($request), $request->user(), $profile);

        return back()->with('success', "Perfil «{$profile->name}» actualizado.");
    }

    public function destroy(ClubProfile $profile)
    {
        $this->profiles->delete($profile);

        return back()->with('success', "Perfil «{$profile->name}» eliminado.");
    }

    protected function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'description' => ['nullable', 'string', 'max:255'],
            'permissions' => ['array'],
            'permissions.*' => ['string', Rule::in(Permission::all())],
        ]);
    }
}
