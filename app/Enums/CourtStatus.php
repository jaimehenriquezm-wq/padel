<?php

namespace App\Enums;


enum CourtStatus: string
{
    use EnumHelpers;

    case Active = 'active';
    case Maintenance = 'maintenance';
    case Retired = 'retired';

    public function getLabel(): string
    {
        return match ($this) {
            self::Active => 'Activa',
            self::Maintenance => 'En mantención',
            self::Retired => 'Dada de baja',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Active => 'success',
            self::Maintenance => 'warning',
            self::Retired => 'gray',
        };
    }
}
