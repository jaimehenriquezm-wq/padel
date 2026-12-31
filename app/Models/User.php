<?php

namespace App\Models;

use App\Casts\UppercaseName;
use App\Enums\Permission;
use App\Enums\Role;
use App\Services\ProfileService;
use App\Support\CurrentClub;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Storage;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasFactory, Notifiable;

    /** Roles que pueden entrar al panel de gestión del club. */
    public const STAFF_ROLES = [Role::Owner, Role::Admin, Role::Reception, Role::Organizer];

    /** Comienzo del nombre de los jugadores inventados (torneo de prueba), para reconocerlos donde aparezcan. */
    public const FICTITIOUS_PREFIX = 'FICTICIO: ';

    protected $guarded = ['id', 'is_superadmin'];

    protected $hidden = ['password', 'remember_token'];

    /** @var array<int, ClubMembership|null> */
    protected array $membershipCache = [];

    protected function casts(): array
    {
        return [
            'name' => UppercaseName::class,
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'birthdate' => 'date',
            'is_superadmin' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    public function clubs(): BelongsToMany
    {
        return $this->belongsToMany(Club::class, 'club_user')
            ->using(ClubMembership::class)
            ->withPivot(['id', 'roles', 'category', 'side', 'is_member', 'member_until', 'notes', 'active'])
            ->withTimestamps();
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(ClubMembership::class);
    }

    public function coachProfiles(): HasMany
    {
        return $this->hasMany(CoachProfile::class);
    }

    public function sanctions(): HasMany
    {
        return $this->hasMany(Sanction::class);
    }

    public function reservations(): HasMany
    {
        return $this->hasMany(Reservation::class);
    }

    public function rankingPoints(): HasMany
    {
        return $this->hasMany(RankingPoint::class);
    }

    // ── Roles por club ─────────────────────────────────────────────────

    public function membershipIn(Club|int|null $club = null): ?ClubMembership
    {
        $clubId = $club instanceof Club ? $club->id : ($club ?? app(CurrentClub::class)->id());
        if (! $clubId) {
            return null;
        }

        if (! array_key_exists($clubId, $this->membershipCache)) {
            $this->membershipCache[$clubId] = ClubMembership::query()
                ->where('club_id', $clubId)->where('user_id', $this->id)->first();
        }

        return $this->membershipCache[$clubId];
    }

    public function forgetMembershipCache(): void
    {
        $this->membershipCache = [];
        app(ProfileService::class)->forget();
    }

    /** @return array<Role> */
    public function rolesIn(Club|int|null $club = null): array
    {
        return $this->membershipIn($club)?->roleEnums() ?? [];
    }

    public function hasRole(Role|array $roles, Club|int|null $club = null): bool
    {
        if ($this->is_superadmin) {
            return true;
        }
        $mine = $this->rolesIn($club);
        foreach (is_array($roles) ? $roles : [$roles] as $role) {
            if (in_array($role, $mine, true)) {
                return true;
            }
        }

        return false;
    }

    public function isClubAdmin(Club|int|null $club = null): bool
    {
        return $this->hasRole([Role::Owner, Role::Admin], $club);
    }

    public function isOwner(Club|int|null $club = null): bool
    {
        return $this->hasRole(Role::Owner, $club);
    }

    /** Personal del club: tiene al menos un permiso del panel (por cualquiera de sus perfiles). */
    /**
     * ¿Le falta confirmar el correo para reservar o inscribirse en línea?
     * Mientras el club no tenga un servicio de correo real (MAIL_MAILER=log), no se exige:
     * el correo de confirmación nunca llegaría.
     */
    public function mustConfirmEmail(): bool
    {
        return ! in_array(config('mail.default'), ['log', 'array'], true) && ! $this->hasVerifiedEmail();
    }

    /** Tiene un teléfono utilizable (8 dígitos o más). */
    public function hasPhone(): bool
    {
        return self::validPhone($this->phone);
    }

    public static function validPhone(?string $phone): bool
    {
        return strlen(preg_replace('/\D+/', '', (string) $phone)) >= 8;
    }

    /** El club exige teléfono (ajuste «require_phone») y a esta persona le falta. */
    public function missingPhoneFor(Club $club): bool
    {
        return $club->setting('require_phone') && ! $this->hasPhone();
    }

    public function isStaff(Club|int|null $club = null): bool
    {
        return $this->permissionsIn($club) !== [];
    }

    // ── Permisos (perfiles configurables por club) ─────────────────────

    /** @return array<string> */
    public function permissionsIn(Club|int|null $club = null): array
    {
        $club = $club instanceof Club ? $club : ($club ? Club::find($club) : app(CurrentClub::class)->get());

        return app(ProfileService::class)->permissionsFor($this, $club);
    }

    public function hasPermission(Permission|string $permission, Club|int|null $club = null): bool
    {
        return in_array($permission instanceof Permission ? $permission->value : $permission, $this->permissionsIn($club), true);
    }

    // ── Acceso ─────────────────────────────────────────────────────────

    /** Clubes donde el usuario es parte del personal (tiene algún perfil con permisos). */
    public function staffClubs()
    {
        if ($this->is_superadmin) {
            return Club::query()->orderBy('name')->get();
        }

        // Un club suspendido no tiene panel: no se ofrece en el menú ni como destino al entrar.
        return $this->clubs()->wherePivot('active', true)->orderBy('name')->get()
            ->filter(fn (Club $club) => $club->isOperational() && $this->isStaff($club))->values();
    }

    /**
     * ¿El club lo desactivó? Un jugador inactivo no puede reservar en línea ni inscribirse en torneos de ese club.
     * Quien no es parte del club no está bloqueado (aún no tiene ficha).
     */
    public function isBlockedIn(Club|int|null $club = null): bool
    {
        $membership = $this->membershipIn($club);

        return $membership !== null && ! $membership->active;
    }

    /** Ya usó su cuenta (entró o confirmó su correo): desde ahí la administra ella misma. */
    public function managesOwnAccount(): bool
    {
        return $this->last_login_at !== null || $this->email_verified_at !== null;
    }

    /**
     * Por qué el personal de $club no puede editar sus datos personales (nombre, correo, teléfono, RUT…), o null si puede.
     * Solo se editan los de quien es únicamente jugador (o profesor) de este club, sin perfil de personal ni otros clubes:
     * cambiar el correo de otra cuenta permitiría quedarse con ella.
     */
    public function contactLockReasonFor(Club $club): ?string
    {
        $memberships = ClubMembership::query()->where('user_id', $this->id)->get();
        $staffRoles = fn (ClubMembership $m) => array_diff($m->roles ?? [], ProfileService::NON_STAFF_ROLES);
        if ($this->is_superadmin || $memberships->contains(fn ($m) => $m->club_id !== $club->id || $staffRoles($m))) {
            return 'Esta persona administra su propia cuenta: sus datos personales solo los cambia ella desde «Mi cuenta».';
        }

        return null;
    }

    public function canManage(Club $club): bool
    {
        return $this->isStaff($club);
    }

    public function displayName(): string
    {
        return $this->name;
    }

    public function shortName(): string
    {
        $fictitious = $this->isFictitious();
        $name = trim($fictitious ? substr($this->name, strlen(self::FICTITIOUS_PREFIX)) : $this->name);
        $parts = preg_split('/\s+/', $name);
        $short = count($parts) > 1 ? $parts[0].' '.mb_substr(end($parts), 0, 1).'.' : $name;

        return $fictitious ? $short.' (FICTICIO)' : $short;
    }

    public function isFictitious(): bool
    {
        return str_starts_with((string) $this->name, self::FICTITIOUS_PREFIX);
    }

    /** Por nombre, con los jugadores ficticios al final. */
    public function scopeRealFirst(Builder $q): Builder
    {
        return $q->orderByRaw('CASE WHEN name LIKE ? THEN 1 ELSE 0 END', [self::FICTITIOUS_PREFIX.'%'])->orderBy('name');
    }

    /** Foto de perfil (cuadrada por CSS); null = avatar con iniciales. */
    public function photoUrl(): ?string
    {
        return $this->photo_path ? Storage::disk('public')->url($this->photo_path) : null;
    }
}
