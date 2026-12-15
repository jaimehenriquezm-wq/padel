<?php

namespace App\Support;

/** Utilidades para exportar CSV que se abren en Excel. */
class Csv
{
    /** Neutraliza celdas que Excel interpretaría como fórmula (empiezan con = + - @, tabulación o retorno). */
    public static function safe(array $row): array
    {
        return array_map(fn ($v) => is_string($v) && $v !== '' && in_array($v[0], ['=', '+', '-', '@', "\t", "\r"], true) ? "'".$v : $v, $row);
    }
}
