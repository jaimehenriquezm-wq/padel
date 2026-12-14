<?php

namespace App\Enums;

/** Gasto fijo (se repite cada mes por un monto parecido) o variable (depende del uso). */
enum ExpenseKind: string
{
    use EnumHelpers;

    case Fixed = 'fixed';
    case Variable = 'variable';

    public function getLabel(): string
    {
        return match ($this) {
            self::Fixed => 'Fijo',
            self::Variable => 'Variable',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Fixed => 'info',
            self::Variable => 'warning',
        };
    }
}
