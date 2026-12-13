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
}
