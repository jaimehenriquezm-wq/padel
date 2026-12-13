<?php

namespace App\Models;

use App\Enums\StageReached;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;

class RankingPointRule extends Model
{
    use BelongsToClub;

    public $timestamps = false;

    protected $guarded = ['id'];

    /** Tabla por defecto (se crea al dar de alta el club). */
    public const DEFAULTS = [
        'tournament' => ['champion' => 100, 'finalist' => 60, 'semifinal' => 36, 'quarterfinal' => 20, 'round_of_16' => 14, 'group' => 10, 'participation' => 5],
        'americano' => ['champion' => 50, 'finalist' => 30, 'semifinal' => 18, 'quarterfinal' => 10, 'round_of_16' => 7, 'group' => 5, 'participation' => 3],
    ];

    protected function casts(): array
    {
        return ['stage_reached' => StageReached::class];
    }
}
