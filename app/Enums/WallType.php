<?php

namespace App\Enums;


enum WallType: string
{
    use EnumHelpers;

    case Panoramic = 'panoramic';
    case Glass = 'glass';
    case Wall = 'wall';

    public function getLabel(): string
    {
        return match ($this) {
            self::Panoramic => 'Cristal panorámico',
            self::Glass => 'Cristal',
            self::Wall => 'Muro',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Panoramic => 'primary',
            self::Glass => 'info',
            self::Wall => 'gray',
        };
    }
}
