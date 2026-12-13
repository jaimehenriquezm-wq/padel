<?php

namespace App\Models\Concerns;

use App\Models\Club;
use App\Support\CurrentClub;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Aísla los datos por club (tenant).
 * - Al crear, completa club_id con el club activo.
 * - Mientras haya un club activo, toda consulta se filtra por él.
 */
trait BelongsToClub
{
    public static function bootBelongsToClub(): void
    {
        static::creating(function ($model) {
            if (empty($model->club_id) && ($id = app(CurrentClub::class)->id())) {
                $model->club_id = $id;
            }
        });

        static::addGlobalScope('club', function (Builder $builder) {
            if ($id = app(CurrentClub::class)->id()) {
                $builder->where($builder->getModel()->getTable().'.club_id', $id);
            }
        });
    }

    public function club(): BelongsTo
    {
        return $this->belongsTo(Club::class);
    }
}
