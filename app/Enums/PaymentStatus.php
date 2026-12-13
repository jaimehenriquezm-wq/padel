<?php

namespace App\Enums;


enum PaymentStatus: string
{
    use EnumHelpers;

    case Paid = 'paid';
    case Pending = 'pending';
    case Refunded = 'refunded';

    public function getLabel(): string
    {
        return match ($this) {
            self::Paid => 'Pagado',
            self::Pending => 'Pendiente',
            self::Refunded => 'Reembolsado',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Paid => 'success',
            self::Pending => 'warning',
            self::Refunded => 'gray',
        };
    }
}
