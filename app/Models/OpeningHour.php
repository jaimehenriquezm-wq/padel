<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;

class OpeningHour extends Model
{
    use BelongsToClub;

    public $timestamps = false;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['closed' => 'boolean', 'weekday' => 'integer'];
    }

    public const WEEKDAYS = [1 => 'Lunes', 2 => 'Martes', 3 => 'Miércoles', 4 => 'Jueves', 5 => 'Viernes', 6 => 'Sábado', 7 => 'Domingo'];
}
