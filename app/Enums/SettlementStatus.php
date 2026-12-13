<?php

namespace App\Enums;


enum SettlementStatus: string
{
    use EnumHelpers;

    case Draft = 'draft';
    case Paid = 'paid';

    public function getLabel(): string
    {
        return match ($this) {
            self::Draft => 'Borrador',
            self::Paid => 'Pagada',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Draft => 'warning',
            self::Paid => 'success',
        };
    }
}
