<?php

namespace App\Casts;

use App\Support\PersonName;
use Illuminate\Contracts\Database\Eloquent\CastsInboundAttributes;
use Illuminate\Database\Eloquent\Model;

/** Deja el nombre en mayúsculas al guardarlo, venga del formulario que venga. */
class UppercaseName implements CastsInboundAttributes
{
    public function set(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        return PersonName::format($value === null ? null : (string) $value);
    }
}
