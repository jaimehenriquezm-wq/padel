<?php

namespace App\Enums;


enum BlockReason: string
{
    use EnumHelpers;

    case Maintenance = 'maintenance';
    case Event = 'event';
    case Tournament = 'tournament';
    case ClassSession = 'class';
    case Other = 'other';

    public function getLabel(): string
    {
        return match ($this) {
            self::Maintenance => 'Mantención',
            self::Event => 'Evento privado',
            self::Tournament => 'Torneo',
            self::ClassSession => 'Clase fija',
            self::Other => 'Otro',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Maintenance => 'warning',
            self::Event => 'info',
            self::Tournament => 'primary',
            self::ClassSession => 'success',
            self::Other => 'gray',
        };
    }
}
