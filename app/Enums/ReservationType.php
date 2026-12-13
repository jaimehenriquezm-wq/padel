<?php

namespace App\Enums;


enum ReservationType: string
{
    use EnumHelpers;

    case Normal = 'normal';
    case ClassSession = 'class';
    case Fixed = 'fixed';
    case Tournament = 'tournament';

    public function getLabel(): string
    {
        return match ($this) {
            self::Normal => 'Arriendo',
            self::ClassSession => 'Clase',
            self::Fixed => 'Turno fijo',
            self::Tournament => 'Torneo',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Normal => 'gray',
            self::ClassSession => 'success',
            self::Fixed => 'info',
            self::Tournament => 'primary',
        };
    }
}
