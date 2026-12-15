<?php

namespace App\Enums;

enum StockMovementType: string
{
    use EnumHelpers;

    case Sale = 'sale';
    case Restock = 'restock';
    case Adjustment = 'adjustment';

    public function getLabel(): string
    {
        return match ($this) {
            self::Sale => 'Venta',
            self::Restock => 'Ingreso de mercadería',
            self::Adjustment => 'Ajuste de inventario',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Sale => 'gray',
            self::Restock => 'success',
            self::Adjustment => 'warning',
        };
    }
}
