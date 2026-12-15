<?php

namespace App\Services;

use App\Enums\Permission as P;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\ClubProfile;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Perfiles y permisos del personal de cada club.
 *
 * Una persona puede tener varios perfiles (sus `key` viven en club_user.roles junto a «jugador» y «profesor»);
 * sus permisos son la unión de los de sus perfiles. El perfil Dueño está bloqueado y siempre tiene todo.
 */
class ProfileService
{
    /** Roles funcionales que no son perfiles de personal. */
    public const NON_STAFF_ROLES = ['jugador', 'profesor'];

    /** @var array<string, array<string>> */
    protected array $cache = [];

    /** Perfiles base: reproducen los accesos de los roles originales. */
    public static function systemProfiles(): array
    {
        $desk = [P::ReservationsView, P::ReservationsManage, P::ReservationsCancel, P::ReservationsDiscount, P::PaymentsCollect,
            P::CashView, P::CashRegister, P::CashHandover, P::SalesCreate, P::ExpensesCreate, P::MembersView, P::MembersManage, P::ShiftsView,
            // Ver torneos: recepción cobra las inscripciones desde la ficha del torneo.
            P::TournamentsView];
        // Productos y stock: por defecto solo el Dueño; él decide a quién más dárselo.
        $admin = array_filter(P::cases(), fn (P $p) => ! in_array($p, [P::CashConfirmHandovers, P::ProfilesManage, P::ProductsManage, P::ProductsRestock], true));

        return [
            Role::Owner->value => ['name' => 'Dueño', 'description' => 'Acceso total al club. No se puede modificar.', 'permissions' => P::cases(), 'locked' => true, 'sort' => 1],
            Role::Admin->value => ['name' => 'Encargado', 'description' => 'Administra el club día a día: todo salvo confirmar rendiciones, editar perfiles y el catálogo de productos.', 'permissions' => $admin, 'sort' => 2],
            Role::Reception->value => ['name' => 'Recepción', 'description' => 'Reservas, cobros, caja, ventas, jugadores e inscripciones de torneos.', 'permissions' => $desk, 'sort' => 3],
            Role::Organizer->value => ['name' => 'Organizador de torneos', 'description' => 'Crea y lleva los torneos.', 'permissions' => [P::TournamentsView, P::TournamentsManage, P::MembersView], 'sort' => 4],
        ];
    }

    /** Crea los perfiles base que falten (no toca los que el club ya ajustó). */
    public function ensureSystemProfiles(Club $club): void
    {
        foreach (self::systemProfiles() as $key => $def) {
            ClubProfile::withoutGlobalScopes()->firstOrCreate(['club_id' => $club->id, 'key' => $key], [
                'name' => $def['name'], 'description' => $def['description'], 'sort' => $def['sort'],
                'permissions' => array_map(fn (P $p) => $p->value, array_values($def['permissions'])),
                'is_system' => true, 'is_locked' => $def['locked'] ?? false,
            ]);
        }
    }

    /** @return Collection<int, ClubProfile> */
    public function profiles(Club $club): Collection
    {
        return ClubProfile::withoutGlobalScopes()->where('club_id', $club->id)->orderBy('sort')->orderBy('name')->get();
    }

    // ── Permisos efectivos ─────────────────────────────────────────────

    /** @return array<string> */
    public function permissionsFor(User $user, ?Club $club): array
    {
        if (! $club) {
            return $user->is_superadmin ? P::all() : [];
        }
        // La modalidad del club acota todo: incluso un superadmin ve solo lo que el club tiene.
        $plan = $club->edition?->permissions() ?? P::all();
        if ($user->is_superadmin) {
            return $plan;
        }
        $key = $user->id.'@'.$club->id;
        if (isset($this->cache[$key])) {
            return $this->cache[$key];
        }
        $membership = $user->membershipIn($club);
        if (! $membership || ! $membership->active) {
            return $this->cache[$key] = [];
        }
        $keys = array_diff($membership->roles ?? [], self::NON_STAFF_ROLES);
        $perms = [];
        foreach ($this->profiles($club)->whereIn('key', $keys) as $profile) {
            if ($profile->is_locked) {
                return $this->cache[$key] = $plan;
            }
            $perms = array_merge($perms, $profile->permissions ?? []);
        }

        return $this->cache[$key] = array_values(array_intersect($plan, array_unique($perms)));
    }

    public function can(User $user, P|string $permission, ?Club $club): bool
    {
        return in_array($permission instanceof P ? $permission->value : $permission, $this->permissionsFor($user, $club), true);
    }

    public function forget(): void
    {
        $this->cache = [];
    }

    /** Opciones de «roles» para la ficha: jugador, profesor y los perfiles del club. */
    public function roleOptions(Club $club): array
    {
        return ['jugador' => Role::Player->getLabel(), 'profesor' => Role::Coach->getLabel()]
            + $this->profiles($club)->pluck('name', 'key')->all();
    }

    /** Claves de perfil que $by puede asignar o quitar: las que no le dan a otro más permisos de los que él tiene. */
    public function assignableKeys(Club $club, User $by): array
    {
        if (! $this->can($by, P::MembersProfiles, $club)) {
            return [];
        }
        $mine = $this->permissionsFor($by, $club);
        $isOwner = $by->is_superadmin || $by->isOwner($club);
        // Solo cuenta lo que la modalidad del club permite: un permiso fuera del plan no da acceso a nada.
        $plan = $club->edition?->permissions() ?? P::all();

        return $this->profiles($club)
            ->filter(fn (ClubProfile $p) => $p->is_locked ? $isOwner : ! array_diff(array_intersect($p->permissions ?? [], $plan), $mine))
            ->pluck('key')->values()->all();
    }

    /**
     * Valida un cambio de perfiles de una persona.
     * Exige permiso para asignar, impide dar perfiles con más permisos que los propios y dejar el club sin dueño.
     */
    public function guardAssignment(Club $club, User $by, array $newRoles, array $currentRoles = [], ?User $target = null): void
    {
        $staffNew = array_diff($newRoles, self::NON_STAFF_ROLES);
        $staffOld = array_diff($currentRoles, self::NON_STAFF_ROLES);
        $changed = array_merge(array_diff($staffNew, $staffOld), array_diff($staffOld, $staffNew));
        if (! $changed) {
            return;
        }
        $valid = $this->profiles($club)->pluck('key')->all();
        if ($unknown = array_diff($staffNew, $valid, $staffOld)) {
            throw new BusinessRuleException('Hay perfiles que no existen en el club: '.implode(', ', $unknown).'.');
        }
        $allowed = $this->assignableKeys($club, $by);
        if ($denied = array_diff($changed, $allowed)) {
            $names = $this->profiles($club)->whereIn('key', $denied)->pluck('name')->all() ?: $denied;
            throw new BusinessRuleException('No puedes asignar ni quitar estos perfiles: '.implode(', ', $names).'. Pide ayuda a quien administra los perfiles del club.');
        }
        if (in_array(Role::Owner->value, $staffOld, true) && ! in_array(Role::Owner->value, $staffNew, true) && $target) {
            $owners = ClubMembership::where('club_id', $club->id)->whereJsonContains('roles', Role::Owner->value)->where('active', true)->count();
            if ($owners <= 1) {
                throw new BusinessRuleException('El club debe tener al menos un dueño. Asigna otro dueño antes de quitar este.');
            }
        }
    }

    /**
     * Valida desactivar (o reactivar) a una persona del club. Si tiene perfiles de personal, cambiar su acceso
     * equivale a quitárselos o devolvérselos: exige poder asignar esos perfiles. Nunca se desactiva al último dueño activo.
     */
    public function guardActivation(Club $club, User $by, ClubMembership $membership, bool $active): void
    {
        if ((bool) $membership->active === $active) {
            return;
        }
        if (! $active && $membership->user_id === $by->id) {
            throw new BusinessRuleException('No puedes desactivarte a ti mismo.');
        }
        $staff = array_values(array_diff($membership->roles ?? [], self::NON_STAFF_ROLES));
        if (! $staff) {
            return;
        }
        if (! $active && in_array(Role::Owner->value, $staff, true)) {
            $owners = ClubMembership::where('club_id', $club->id)->whereJsonContains('roles', Role::Owner->value)->where('active', true)->count();
            if ($owners <= 1) {
                throw new BusinessRuleException('No puedes desactivar al único dueño activo del club. Asigna otro dueño antes.');
            }
        }
        if ($denied = array_diff($staff, $this->assignableKeys($club, $by))) {
            $names = $this->profiles($club)->whereIn('key', $denied)->pluck('name')->all() ?: $denied;
            throw new BusinessRuleException(($active ? 'No puedes reactivar' : 'No puedes desactivar').' a esta persona: tiene perfiles de personal que tú no puedes asignar ('
                .implode(', ', $names).'). Pide ayuda a quien administra los perfiles del club.');
        }
    }

    // ── Administración de perfiles ─────────────────────────────────────

    /** @param array{name:string, description?:?string, permissions:array<string>} $data */
    public function save(Club $club, array $data, User $by, ?ClubProfile $profile = null): ClubProfile
    {
        if ($profile?->is_locked) {
            throw new BusinessRuleException('El perfil Dueño tiene acceso total y no se puede modificar.');
        }
        $name = trim($data['name']);
        $taken = ClubProfile::withoutGlobalScopes()->where('club_id', $club->id)->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->when($profile, fn ($q) => $q->where('id', '!=', $profile->id))->exists();
        if ($taken) {
            throw new BusinessRuleException("Ya existe un perfil llamado «{$name}».");
        }

        $before = $profile?->permissions ?? [];
        // La pantalla solo muestra los permisos de la modalidad: los que el perfil ya traía fuera de ella se conservan.
        $plan = $club->edition?->permissions() ?? P::all();
        $perms = $this->normalize(array_merge(array_intersect($data['permissions'] ?? [], $plan), array_diff($before, $plan)));
        // Nadie puede dar permisos que no tiene (se mantienen los que el perfil ya traía).
        $mine = $this->permissionsFor($by, $club);
        if ($escalation = array_diff($perms, $mine, $before)) {
            $labels = array_map(fn ($p) => P::from($p)->getLabel(), $escalation);
            throw new BusinessRuleException('No puedes otorgar permisos que tú no tienes: '.implode('; ', $labels).'.');
        }
        if ($removed = array_diff($before, $perms, $mine)) {
            throw new BusinessRuleException('No puedes quitar permisos que tú no tienes.');
        }

        $profile ??= new ClubProfile(['club_id' => $club->id, 'key' => 'perfil-'.Str::lower(Str::random(8)), 'is_system' => false]);
        $profile->fill(['name' => $name, 'description' => $data['description'] ?? null, 'permissions' => $perms])->save();

        $added = array_diff($perms, $before);
        $removed = array_diff($before, $perms);
        $detail = $profile->wasRecentlyCreated
            ? 'Perfil creado: '.$name.' ('.count($perms).' permisos)'
            : "Perfil «{$name}» actualizado".($added ? ' · agrega: '.implode(', ', array_map(fn ($p) => P::from($p)->getLabel(), $added)) : '')
                .($removed ? ' · quita: '.implode(', ', array_map(fn ($p) => P::from($p)->getLabel(), $removed)) : '');
        AuditLog::record($profile->wasRecentlyCreated ? 'profile.created' : 'profile.updated', $profile, $detail, ['added' => array_values($added), 'removed' => array_values($removed)]);
        $this->forget();

        return $profile;
    }

    public function delete(ClubProfile $profile): void
    {
        if ($profile->is_system) {
            throw new BusinessRuleException('Los perfiles base no se eliminan; puedes ajustar sus permisos.');
        }
        if ($n = $profile->members()->count()) {
            throw new BusinessRuleException("Hay {$n} ".($n === 1 ? 'persona' : 'personas')." con el perfil «{$profile->name}». Cámbiales el perfil antes de eliminarlo.");
        }
        AuditLog::record('profile.deleted', $profile, 'Perfil eliminado: '.$profile->name);
        $profile->delete();
        $this->forget();
    }

    /** Ordena, descarta claves inválidas y agrega los permisos requeridos (editar exige ver). */
    protected function normalize(array $perms): array
    {
        $set = [];
        foreach ($perms as $p) {
            if ($perm = P::tryFrom((string) $p)) {
                $set[$perm->value] = true;
                foreach ($perm->requires() as $req) {
                    $set[$req->value] = true;
                }
            }
        }

        return array_values(array_intersect(P::all(), array_keys($set)));
    }
}
