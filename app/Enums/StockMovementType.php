<?php

namespace App\Enums;

enum StockMovementType: string
{
    use EnumHelpers;

    case Sale = 'sale';
    case Restock = 'restock';
    case Adjustment = 'adjustment';
    case Void = 'void';
    case Internal = 'internal';

    public function getLabel(): string
    {
        return match ($this) {
            self::Sale => 'Venta',
            self::Restock => 'Ingreso de mercadería',
            self::Adjustment => 'Ajuste de inventario',
            self::Void => 'Venta anulada',
            self::Internal => 'Retiro del equipo',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Sale => 'gray',
            self::Restock => 'success',
            self::Adjustment => 'warning',
            self::Void => 'info',
            self::Internal => 'danger',
        };
    }
}
