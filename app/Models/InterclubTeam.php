<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;

/** Equipo (club) de un interclub. `is_own` = el club anfitrión del sistema. */
class InterclubTeam extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['is_own' => 'boolean'];
    }
}
