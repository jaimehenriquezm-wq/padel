<?php

namespace App\Enums;


enum BlockReason: string
{
    use EnumHelpers;

    case Maintenance = 'maintenance';
    case Event = 'event';
    case Tournament = 'tournament';
    case Class = 'class';
    case Other = 'other';

    public function getLabel(): string
    {
        return match ($this) {
            self::Maintenance => 'Mantención',
            self::Event => 'Evento privado',
            self::Tournament => 'Torneo',
            self::Class => 'Clase fija',
            self::Other => 'Otro',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Maintenance => 'warning',
            self::Event => 'info',
            self::Tournament => 'primary',
            self::Class => 'success',
            self::Other => 'gray',
        };
    }
}
