<?php

namespace App\Enums;

trait EnumHelpers
{
    /** @return array<string, string> valor => etiqueta, para selects. */
    public static function options(): array
    {
        $out = [];
        foreach (self::cases() as $case) {
            $out[$case->value] = $case->getLabel();
        }

        return $out;
    }

    /** Lista [{value, label}] para selects que recorren las opciones en orden. */
    public static function optionList(): array
    {
        return array_map(fn ($case) => ['value' => $case->value, 'label' => $case->getLabel()], self::cases());
    }
}
