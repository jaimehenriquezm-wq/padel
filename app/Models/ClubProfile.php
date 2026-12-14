<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;

/**
 * Perfil de personal del club (Dueño, Encargado, Recepción, Organizador o uno propio).
 * Se asigna a una persona guardando su `key` en club_user.roles.
 */
class ClubProfile extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['permissions' => '[]', 'is_system' => false, 'is_locked' => false, 'sort' => 100];

    protected function casts(): array
    {
        return ['permissions' => 'array', 'is_system' => 'boolean', 'is_locked' => 'boolean'];
    }

    public function members()
    {
        return ClubMembership::query()->where('club_id', $this->club_id)->whereJsonContains('roles', $this->key);
    }
}
