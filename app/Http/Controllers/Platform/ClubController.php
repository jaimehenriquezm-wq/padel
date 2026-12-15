<?php

namespace App\Http\Controllers\Platform;

use App\Enums\ClubEdition;
use App\Enums\ClubStatus;
use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\Club;
use App\Models\SubscriptionPayment;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\InvitationService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Superadministrador: alta y control de los clubes de la plataforma. */
class ClubController extends Controller
{
    public function index()
    {
        $clubs = Club::withCount(['courts', 'memberships'])->orderBy('name')->get()->map(fn (Club $c) => [
            'id' => $c->id, 'name' => $c->name, 'slug' => $c->slug, 'city' => $c->city, 'logo' => $c->logoUrl(), 'color' => $c->primary_color,
            'status' => $c->status->value, 'status_label' => $c->status->getLabel(),
            'edition' => $c->edition->value, 'edition_label' => $c->edition->getLabel(),
            'billing_cycle' => $c->billing_cycle, 'plan_price' => $c->plan_price,
            'paid_until' => $c->paid_until?->format('Y-m-d'),
            'overdue' => $c->paid_until && $c->paid_until->isPast(),
            'courts' => $c->courts_count, 'members' => $c->memberships_count,
            'reservations_month' => $c->reservations()->where('starts_at', '>=', now()->startOfMonth())->count(),
            'url' => route('club.home', ['club' => $c->slug]),
            'admin_url' => route('admin.dashboard', ['club' => $c->slug]),
        ]);

        return Inertia::render('platform/clubs/index', [
            'clubs' => $clubs,
            'totals' => [
                'clubs' => $clubs->count(),
                'active' => $clubs->where('status', 'active')->count(),
                'mrr' => (int) Club::where('status', 'active')->get()->sum(fn ($c) => $c->billing_cycle === 'annual' ? round($c->plan_price / 12) : $c->plan_price),
                'overdue' => $clubs->where('overdue', true)->count(),
            ],
        ]);
    }

    public function create()
    {
        return Inertia::render('platform/clubs/form', ['club' => null, 'statuses' => ClubStatus::options(), 'editions' => ClubEdition::optionsWithDescription()]);
    }

    public function store(Request $request, ClubSetupService $setup)
    {
        $data = $this->validated($request);
        $owner = $request->validate([
            'owner_name' => ['required', 'string', 'max:120'],
            'owner_email' => ['required', 'email'],
            'owner_password' => ['nullable', 'string', 'min:8'],
        ]);
        $isNew = ! User::where('email', $owner['owner_email'])->exists();
        $club = $setup->create($data, ['name' => $owner['owner_name'], 'email' => $owner['owner_email'], 'password' => $owner['owner_password'] ?? null]);
        $this->storeFiles($request, $club);
        if ($isNew && empty($owner['owner_password'])) {
            rescue(fn () => app(InvitationService::class)->invite($club, User::where('email', $owner['owner_email'])->first()), report: true);
        }

        return redirect()->route('platform.clubs.edit', $club->id)->with('success', "Club {$club->name} creado.");
    }

    public function edit(Club $club)
    {
        return Inertia::render('platform/clubs/form', [
            'club' => $club->makeVisible([])->toArray() + ['logo_url' => $club->logoUrl(), 'has_flow' => filled($club->flow_api_key)],
            'statuses' => ClubStatus::options(),
            'editions' => ClubEdition::optionsWithDescription(),
            'payments' => $club->subscriptionPayments()->latest('paid_on')->get(),
            'staff' => $club->members()->get()->filter(fn ($u) => array_intersect($u->pivot->roles ?? [], ['dueno', 'admin']))
                ->map(fn ($u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'roles' => $u->pivot->roles])->values(),
        ]);
    }

    public function update(Request $request, Club $club)
    {
        $club->update($this->validated($request, $club));
        $this->storeFiles($request, $club);

        return back()->with('success', 'Club actualizado.');
    }

    public function recordPayment(Request $request, Club $club)
    {
        $data = $request->validate([
            'cycle' => ['required', Rule::in(['monthly', 'annual'])],
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['required', 'string'],
            'paid_on' => ['required', 'date'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $start = $club->paid_until && $club->paid_until->isFuture() ? $club->paid_until->addDay() : now()->startOfDay();
        $end = $data['cycle'] === 'annual' ? $start->addYear()->subDay() : $start->addMonth()->subDay();
        SubscriptionPayment::create($data + ['club_id' => $club->id, 'period_start' => $start, 'period_end' => $end, 'recorded_by' => $request->user()->id]);
        $club->update(['paid_until' => $end, 'billing_cycle' => $data['cycle'], 'status' => ClubStatus::Active]);

        return back()->with('success', 'Pago registrado. Pagado hasta el '.$end->format('d/m/Y').'.');
    }

    public function addAdmin(Request $request, Club $club, ClubSetupService $setup)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email'],
            'password' => ['nullable', 'string', 'min:8'],
            'role' => ['required', Rule::in(['dueno', 'admin'])],
        ]);
        $user = User::firstOrCreate(['email' => $data['email']], ['name' => $data['name'], 'password' => $data['password'] ?? str()->random(24)]);
        $setup->addMember($club, $user, [$data['role']]);
        if ($user->wasRecentlyCreated && empty($data['password'])) {
            rescue(fn () => app(InvitationService::class)->invite($club, $user), report: true);
        }

        $label = mb_strtolower(Role::from($data['role'])->getLabel());
        // Una cuenta que ya existía conserva su clave: la escrita en el formulario no se aplica.
        $kept = ! $user->wasRecentlyCreated && ! empty($data['password']) ? ' La cuenta ya existía; se mantuvo su contraseña.' : '';

        return back()->with('success', "{$user->name} agregado como {$label}.{$kept}");
    }

    protected function validated(Request $request, ?Club $club = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            // El slug es el subdominio del club (padelissimo.padelea.cl): minúsculas, números y guiones.
            'slug' => ['required', 'string', 'max:60', 'regex:/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/', Rule::notIn(Club::RESERVED_SLUGS),
                Rule::unique('clubs', 'slug')->ignore($club?->id)],
            'legal_name' => ['nullable', 'string', 'max:160'],
            'rut' => ['nullable', 'string', 'max:12'],
            'primary_color' => ['nullable', 'string', 'max:9'],
            'description' => ['nullable', 'string', 'max:2000'],
            'phone' => ['nullable', 'string', 'max:30'],
            'whatsapp' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email'],
            'admin_email' => ['nullable', 'email'],
            'website' => ['nullable', 'string', 'max:255'],
            'instagram' => ['nullable', 'string', 'max:255'],
            'facebook' => ['nullable', 'string', 'max:255'],
            'tiktok' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:255'],
            'commune' => ['nullable', 'string', 'max:120'],
            'city' => ['nullable', 'string', 'max:120'],
            'region' => ['nullable', 'string', 'max:120'],
            'maps_url' => ['nullable', 'string', 'max:500'],
            'status' => ['required', Rule::enum(ClubStatus::class)],
            'edition' => ['nullable', Rule::enum(ClubEdition::class)],
            'plan' => ['nullable', 'string', 'max:60'],
            'billing_cycle' => ['required', Rule::in(['monthly', 'annual'])],
            'plan_price' => ['nullable', 'integer', 'min:0'],
            'trial_ends_on' => ['nullable', 'date'],
            'billing_notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $data['plan_price'] = (int) ($data['plan_price'] ?? 0);
        if (empty($data['edition'])) {
            unset($data['edition']); // al crear queda «Completo»; al editar no cambia
        }

        return $data;
    }

    protected function storeFiles(Request $request, Club $club): void
    {
        $request->validate(['logo' => ['nullable', 'image', 'max:2048'], 'cover' => ['nullable', 'image', 'max:4096']]);
        if ($request->hasFile('logo')) {
            $club->update(['logo_path' => $request->file('logo')->store("clubs/{$club->id}", 'public')]);
        }
        if ($request->hasFile('cover')) {
            $club->update(['cover_path' => $request->file('cover')->store("clubs/{$club->id}", 'public')]);
        }
    }
}
