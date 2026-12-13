<?php

namespace App\Enums;


enum PaymentMethod: string
{
    use EnumHelpers;

    case Cash = 'cash';
    case Transfer = 'transfer';
    case Debit = 'debit';
    case Credit = 'credit';
    case Flow = 'flow';

    public function getLabel(): string
    {
        return match ($this) {
            self::Cash => 'Efectivo',
            self::Transfer => 'Transferencia',
            self::Debit => 'Débito',
            self::Credit => 'Crédito',
            self::Flow => 'Flow (en línea)',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Cash => 'success',
            self::Transfer => 'info',
            self::Debit => 'primary',
            self::Credit => 'primary',
            self::Flow => 'warning',
        };
    }
}
