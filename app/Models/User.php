<?php

namespace App\Models;

use App\Enums\Role;
use App\Support\CurrentClub;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasFactory, Notifiable;

    /** Roles que pueden entrar al panel de gestión del club. */
    public const STAFF_ROLES = [Role::Owner, Role::Admin, Role::Reception, Role::Organizer];

    protected $guarded = ['id', 'is_superadmin'];

    protected $hidden = ['password', 'remember_token'];

    /** @var array<int, ClubMembership|null> */
    protected array $membershipCache = [];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'birthdate' => 'date',
            'is_superadmin' => 'boolean',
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

    public function isStaff(Club|int|null $club = null): bool
    {
        return $this->hasRole(self::STAFF_ROLES, $club);
    }

    // ── Acceso ─────────────────────────────────────────────────────────

    /** Clubes donde el usuario es parte del personal (admin, recepción u organizador). */
    public function staffClubs()
    {
        if ($this->is_superadmin) {
            return Club::query()->orderBy('name')->get();
        }

        return $this->clubs()->wherePivot('active', true)->where(function ($q) {
            foreach (self::STAFF_ROLES as $role) {
                $q->orWhereJsonContains('club_user.roles', $role->value);
            }
        })->orderBy('name')->get();
    }

    public function canManage(Club $club): bool
    {
        if ($this->is_superadmin) {
            return true;
        }
        $m = $this->membershipIn($club);

        return $m && $m->active && $m->hasAnyRole(self::STAFF_ROLES);
    }

    public function displayName(): string
    {
        return $this->name;
    }

    public function shortName(): string
    {
        $parts = preg_split('/\s+/', trim($this->name));

        return count($parts) > 1 ? $parts[0].' '.mb_substr(end($parts), 0, 1).'.' : $this->name;
    }
}
