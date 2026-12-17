<?php

namespace App\Models;

use App\Enums\Role;
use App\Enums\Side;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\Pivot;

/** Un usuario dentro de un club: sus roles y su ficha de jugador en ese club. */
class ClubMembership extends Pivot
{
    protected $table = 'club_user';

    public $incrementing = true;

    protected $guarded = ['id'];

    protected $attributes = ['is_member' => false, 'active' => true];

    protected function casts(): array
    {
        return [
            'roles' => 'array',
            'side' => Side::class,
            'is_member' => 'boolean',
            'member_until' => 'date',
            'active' => 'boolean',
            'invited_at' => 'datetime',
            'unlocked_levels' => 'array',
        ];
    }

    public function club(): BelongsTo
    {
        return $this->belongsTo(Club::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return array<Role> */
    public function roleEnums(): array
    {
        return array_values(array_filter(array_map(fn ($r) => Role::tryFrom($r), $this->roles ?? [])));
    }

    public function hasAnyRole(array $roles): bool
    {
        return (bool) array_intersect(array_map(fn (Role $r) => $r->value, $roles), $this->roles ?? []);
    }

    public function isActiveMember(): bool
    {
        return $this->is_member && (! $this->member_until || $this->member_until->isFuture() || $this->member_until->isToday());
    }
}
