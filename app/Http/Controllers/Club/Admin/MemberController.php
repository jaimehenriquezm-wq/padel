<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\PaymentMethod;
use App\Enums\Permission;
use App\Enums\Role;
use App\Enums\SanctionScope;
use App\Enums\Side;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ClubMembership;
use App\Models\Reservation;
use App\Models\Sale;
use App\Models\Sanction;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\BalanceService;
use App\Services\ClubSetupService;
use App\Services\InvitationService;
use App\Services\MemberRemovalService;
use App\Services\PlayerCategoryService;
use App\Services\ProfileService;
use App\Services\RankingService;
use App\Services\SanctionGuard;
use App\Services\Tournament\EligibilityService;
use App\Support\CurrentClub;
use App\Support\PersonName;
use App\Support\PlayerCategory;
use App\Support\Present;
use App\Support\WhatsApp;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

/** Jugadores, socios, profesores y personal del club. */
class MemberController extends Controller
{
    public function __construct(protected CurrentClub $current, protected ProfileService $profiles) {}

    public function index(Request $request)
    {
        $club = $this->current->get();
        $q = ClubMembership::with('user')->where('club_id', $club->id)
            ->when($request->query('rol'), fn ($q, $r) => $q->whereJsonContains('roles', $r))
            ->when($request->boolean('socios'), fn ($q) => $q->where('is_member', true))
            ->when($request->query('buscar'), fn ($q, $s) => $q->whereHas('user', fn ($u) => $u->where('name', 'like', '%'.PersonName::format($s).'%')
                ->orWhere('email', 'like', "%$s%")->orWhere('phone', 'like', "%$s%")->orWhere('rut', 'like', "%$s%")))
            ->join('users', 'users.id', '=', 'club_user.user_id')->orderBy('users.name')->select('club_user.*');

        $sanctioned = Sanction::activeBlocking()->pluck('user_id')->all();

        return Inertia::render('admin/members/index', [
            'members' => $q->paginate(40)->withQueryString()->through(fn ($m) => $this->row($m, $sanctioned)),
            'filters' => $request->only(['rol', 'socios', 'buscar']),
            'roles' => $this->profiles->roleOptions($club),
            'methods' => collect(PaymentMethod::optionList())->reject(fn ($m) => $m['value'] === 'flow')->values(),
            'can_manage_roles' => $request->user()->hasPermission(Permission::MembersProfiles, $club),
            'assignable' => $this->profiles->assignableKeys($club, $request->user()),
            'counts' => [
                'total' => ClubMembership::where('club_id', $club->id)->count(),
                'members' => ClubMembership::where('club_id', $club->id)->where('is_member', true)->count(),
                'coaches' => ClubMembership::where('club_id', $club->id)->whereJsonContains('roles', 'profesor')->count(),
                'sanctioned' => count(array_unique($sanctioned)),
            ],
            'promotions' => app(RankingService::class)->promotionSuggestions($club),
        ]);
    }

    public function search(Request $request)
    {
        $s = trim((string) $request->query('q'));
        // Un club externo también encuentra a los jugadores del club que organiza sus campeonatos.
        $clubIds = array_filter([$this->current->id(), $this->current->get()->organizer_club_id]);
        $users = User::query()->whereHas('memberships', fn ($m) => $m->whereIn('club_id', $clubIds))
            ->when($s, fn ($q) => $q->where(fn ($w) => $w->where('name', 'like', '%'.PersonName::format($s).'%')->orWhere('phone', 'like', "%$s%")
                ->orWhere('rut', 'like', "%$s%")->orWhere('email', 'like', "%$s%")))
            ->realFirst()->limit(12)->get();
        $guard = app(SanctionGuard::class);

        return response()->json($users->map(fn ($u) => Present::userBrief($u) + [
            'sanctioned' => (bool) $guard->blockingFor($u->id, $this->current->id(), SanctionScope::Reservations),
            'is_member' => (bool) $u->membershipIn($this->current->id())?->isActiveMember(),
        ]));
    }

    public function store(Request $request, InvitationService $invitations, ClubSetupService $setup)
    {
        $club = $this->current->get();
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['nullable', 'email'],
            'phone' => ['nullable', 'string', 'max:30'],
            'rut' => ['nullable', 'string', 'max:12'],
            'gender' => ['nullable', Rule::in(['male', 'female'])],
            'birthdate' => ['nullable', 'date'],
            'roles' => ['array'],
            'roles.*' => ['string', 'max:40'],
            'category' => ['nullable', 'string', 'max:20'],
            'side' => ['nullable', Rule::enum(Side::class)],
            'is_member' => ['boolean'],
            'member_until' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'password' => ['nullable', 'string', 'min:8'],
        ]);
        $roles = $data['roles'] ?? [Role::Player->value];
        $this->guardRoles($request, $roles);

        $user = (! empty($data['email']) ? User::where('email', $data['email'])->first() : null)
            ?? (! empty($data['rut']) ? User::where('rut', $data['rut'])->first() : null);
        $isNew = ! $user;
        // Una cuenta que ya existe en Padelea no se toca: solo se suma al club, sin mostrar sus datos personales.
        $existing = $user && ! $user->membershipIn($club);
        if (! $user) {
            $user = User::create(collect($data)->only(['name', 'email', 'phone', 'rut', 'gender', 'birthdate', 'password'])->filter()->all());
        }
        $setup->addMember($club, $user, $roles, collect($data)->only(['category', 'side', 'is_member', 'member_until', 'notes'])->all());
        $names = $this->profiles->roleOptions($club);
        AuditLog::record('member.created', $user->membershipIn($club), "{$user->name} agregado al club como ".implode(', ', array_map(fn ($k) => $names[$k] ?? $k, $roles))
            .($existing ? ' (ya tenía cuenta en Padelea)' : ''), ['roles' => array_values($roles)]);
        // Usuario nuevo sin clave: se le invita por correo a crearla.
        $invited = $isNew && $user->email && empty($data['password']);
        if ($invited) {
            rescue(fn () => $invitations->invite($club, $user), report: true);
        }

        if ($request->expectsJson() && ! $request->header('X-Inertia')) {
            return response()->json($existing
                ? ['id' => $user->id, 'name' => $user->name, 'short' => $user->shortName(), 'phone' => null, 'email' => null, 'existing' => true]
                : Present::userBrief($user));
        }

        return back()->with('success', match (true) {
            $existing => "{$user->name} ya tenía cuenta en Padelea; la agregamos al club con esa cuenta.",
            $invited => "{$user->name} quedó registrado en el club. Le enviamos un correo para crear su clave.",
            default => "{$user->name} quedó registrado en el club.",
        });
    }

    public function invite(User $user, InvitationService $invitations)
    {
        $club = $this->current->get();
        abort_unless($user->membershipIn($club), 404);
        $invitations->invite($club, $user);

        return back()->with('success', "Invitación enviada a {$user->email}.");
    }

    public function show(User $user, BalanceService $balances, RankingService $ranking)
    {
        $club = $this->current->get();
        $membership = $user->membershipIn($club);
        abort_unless($membership, 404);

        return Inertia::render('admin/members/show', [
            'member' => $this->row($membership, Sanction::activeBlocking()->pluck('user_id')->all()) + [
                'rut' => $user->rut, 'gender' => $user->gender, 'birthdate' => $user->birthdate?->format('Y-m-d'),
                'notes' => $membership->notes, 'member_until' => $membership->member_until?->format('Y-m-d'),
                'invited_at' => $membership->invited_at?->format('d/m/Y H:i'),
                'whatsapp' => WhatsApp::member($user, $club, $balance = $balances->balanceFor($club, $user->id)),
                'contact_lock' => $lock = $user->contactLockReasonFor($club),
                'email_locked' => ! $lock && $user->email && $user->managesOwnAccount(),
                'can_invite' => app(InvitationService::class)->canInvite($user),
                'photo' => $user->photoUrl(),
                'locks' => ($eligibility = app(EligibilityService::class))->locks($club, $user),
                'titles' => collect($eligibility->titlesByLevel($club, $user->id))
                    ->map(fn ($n, $level) => ['level' => PlayerCategory::label($level, $club), 'titles' => $n])->values(),
                'unlocked_levels' => array_map(fn ($l) => PlayerCategory::label((int) $l, $club), $membership->unlocked_levels ?? []),
                'profile_url' => route('club.players.show', $user),
                // Por qué no se puede eliminar (null = se puede).
                'remove_block' => app(MemberRemovalService::class)->blockReason($club, $user, request()->user()),
            ],
            'stats' => [
                'reservations' => Reservation::where('user_id', $user->id)->whereNotIn('status', ['cancelled'])->count(),
                'no_shows' => Reservation::where('user_id', $user->id)->where('status', 'no_show')->count(),
                'late_cancellations' => Reservation::where('user_id', $user->id)->where('status', 'late_cancelled')->count(),
                'spent' => (int) Reservation::where('user_id', $user->id)->sum('paid'),
                'consumption' => (int) Sale::where('user_id', $user->id)->sum('total'),
                'balance' => $balance,
                'ranking_points' => $ranking->pointsFor($club->id, [$user->id])[$user->id] ?? 0,
            ],
            'reservations' => Reservation::with(['court', 'coach'])->where('user_id', $user->id)->latest('starts_at')->limit(15)->get()->map(fn ($r) => Present::reservation($r)),
            'registrations' => TournamentRegistration::with(['category.tournament', 'player1', 'player2'])
                ->where(fn ($q) => $q->where('player1_id', $user->id)->orWhere('player2_id', $user->id))->latest()->limit(10)->get()
                ->map(fn ($r) => Present::registration($r) + ['tournament' => $r->category->tournament->name, 'category' => $r->category->name]),
            'sales' => Sale::with(['user', 'seller'])->where('user_id', $user->id)->latest('sold_at')->limit(20)->get()->map(fn ($s) => Present::sale($s)),
            'sanctions' => Sanction::with(['applier', 'lifter', 'user'])->where('user_id', $user->id)->latest()->get()->map(fn ($s) => Present::sanction($s)),
            'roles' => $this->profiles->roleOptions($club),
            'methods' => collect(PaymentMethod::optionList())->reject(fn ($m) => $m['value'] === 'flow')->values(),
            'can_manage_roles' => request()->user()->hasPermission(Permission::MembersProfiles, $club),
            'assignable' => $this->profiles->assignableKeys($club, request()->user()),
            'can_edit' => request()->user()->hasPermission(Permission::MembersManage, $club),
        ]);
    }

    public function update(Request $request, User $user)
    {
        $club = $this->current->get();
        $membership = $user->membershipIn($club);
        abort_unless($membership, 404);
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['nullable', 'email', Rule::unique('users', 'email')->ignore($user->id)],
            'phone' => ['nullable', 'string', 'max:30'],
            'rut' => ['nullable', 'string', 'max:12', Rule::unique('users', 'rut')->ignore($user->id)],
            'gender' => ['nullable', Rule::in(['male', 'female'])],
            'birthdate' => ['nullable', 'date'],
            'roles' => ['array', 'min:1'],
            'roles.*' => ['string', 'max:40'],
            'category' => ['nullable', 'string', 'max:20'],
            'side' => ['nullable', Rule::enum(Side::class)],
            'is_member' => ['boolean'],
            'member_until' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'active' => ['boolean'],
        ]);
        $update = [];
        // Quien solo asigna perfiles (sin «editar jugadores») cambia únicamente los perfiles.
        if ($request->user()->hasPermission(Permission::MembersManage, $club)) {
            // Desactivar a alguien del personal equivale a quitarle sus perfiles: mismas reglas (y nunca al último dueño).
            if (array_key_exists('active', $data)) {
                $this->profiles->guardActivation($club, $request->user(), $membership, (bool) $data['active']);
            }
            if (isset($data['roles'])) {
                $this->guardRoles($request, $data['roles'], $membership->roles ?? [], $user);
            }
            // Datos personales: solo de quien es únicamente jugador de este club (si no, la cuenta es de la persona).
            if (! $user->contactLockReasonFor($club)) {
                $personal = collect($data)->only(['name', 'phone', 'rut', 'gender', 'birthdate'])->all();
                // El correo es el acceso a la cuenta: no se cambia si la persona ya la usa, y nunca se borra.
                if (array_key_exists('email', $data) && ! ($user->email && $user->managesOwnAccount())) {
                    if (blank($data['email']) && $user->email) {
                        throw ValidationException::withMessages(['email' => 'El correo no se puede borrar; corrígelo si está mal.']);
                    }
                    $personal['email'] = $data['email'] ?: null;
                }
                $user->fill($personal);
                if ($user->isDirty('email')) {
                    $old = $user->getOriginal('email');
                    $user->email_verified_at = null;
                    AuditLog::record('member.email_changed', $membership, "{$user->name}: correo de «".($old ?: '—')."» a «{$user->email}»");
                }
                $user->save();
            }
            $update = collect($data)->only(['side', 'is_member', 'member_until', 'notes', 'active'])->all();
            // La categoría define en qué torneos puede jugar: el cambio se audita y se avisa al jugador.
            if (array_key_exists('category', $data)) {
                app(PlayerCategoryService::class)->change($membership, $data['category']);
            }
            if (array_key_exists('active', $update) && (bool) $update['active'] !== (bool) $membership->active) {
                AuditLog::record($update['active'] ? 'member.reactivated' : 'member.deactivated', $membership,
                    "{$user->name} ".($update['active'] ? 'reactivado' : 'desactivado').' en el club');
            }
        }
        if (isset($data['roles'])) {
            $before = $membership->roles ?? [];
            $this->guardRoles($request, $data['roles'], $before, $user);
            $update['roles'] = array_values(array_unique($data['roles']));
            if (array_values(array_diff(array_merge($before, $update['roles']), array_intersect($before, $update['roles'])))) {
                $names = $this->profiles->roleOptions($club);
                $label = fn (array $r) => implode(', ', array_map(fn ($k) => $names[$k] ?? $k, $r)) ?: '—';
                AuditLog::record('member.profiles', $membership, "{$user->name}: perfiles de «{$label($before)}» a «{$label($update['roles'])}»");
            }
        }
        $membership->update($update);
        $user->forgetMembershipCache();

        return back()->with('success', 'Ficha actualizada.');
    }

    /** Elimina al jugador del club; sus reservas quedan a su nombre como invitado. */
    public function destroy(Request $request, User $user, MemberRemovalService $removal)
    {
        $name = $user->name;
        $deleted = $removal->remove($this->current->get(), $user, $request->user());

        return redirect()->route('admin.members.index')->with('success', $deleted
            ? "{$name} fue eliminado. Sus reservas quedan a su nombre como invitado."
            : "{$name} ya no aparece en los jugadores del club (conserva su cuenta de Padelea).");
    }

    /** Sube al jugador a la categoría anterior al nivel en que quedó bloqueado por títulos. */
    public function promote(Request $request, User $user, PlayerCategoryService $categories)
    {
        $membership = $user->membershipIn($this->current->get());
        abort_unless($membership, 404);
        $data = $request->validate(['level' => ['required', 'integer', 'min:1']]);
        $target = $categories->promote($membership, (int) $data['level']);

        return back()->with('success', "{$user->name} ahora es de {$target}. Le avisamos por correo.");
    }

    /** Permite que siga jugando un nivel pese a los títulos ganados. */
    public function unlock(Request $request, User $user, PlayerCategoryService $categories)
    {
        $membership = $user->membershipIn($this->current->get());
        abort_unless($membership, 404);
        $data = $request->validate(['level' => ['required', 'integer', 'min:1']]);
        abort_unless(PlayerCategory::exists((int) $data['level'], $membership->club), 422);
        $categories->unlock($membership, (int) $data['level']);

        return back()->with('success', "{$user->name} puede seguir jugando ".PlayerCategory::label((int) $data['level'], $membership->club).'.');
    }

    /** Valida el cambio de perfiles de personal (permiso para asignar, sin escalar privilegios, siempre un dueño). */
    protected function guardRoles(Request $request, array $roles, array $current = [], ?User $target = null): void
    {
        $this->profiles->guardAssignment($this->current->get(), $request->user(), $roles, $current, $target);
    }

    protected function row(ClubMembership $m, array $sanctioned): array
    {
        $u = $m->user;

        return Present::userBrief($u) + [
            'photo' => $u->photoUrl(),
            'roles' => $m->roles,
            'category' => $m->category,
            'side' => $m->side?->value,
            'is_member' => $m->isActiveMember(),
            'active' => $m->active,
            'sanctioned' => in_array($u->id, $sanctioned, true),
            'since' => $m->created_at?->format('d/m/Y'),
        ];
    }
}
