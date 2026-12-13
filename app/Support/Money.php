<?php

namespace App\Support;

class Money
{
    /** Formatea pesos chilenos: 12500 → "$12.500". */
    public static function clp(int|float|null $amount): string
    {
        return '$'.number_format((int) round($amount ?? 0), 0, ',', '.');
    }
}
