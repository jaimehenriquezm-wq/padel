<?php

namespace App\Enums;


enum WallType: string
{
    use EnumHelpers;

    case Glass = 'glass';
    case Wall = 'wall';

    public function getLabel(): string
    {
        return match ($this) {
            self::Glass => 'Cristal',
            self::Wall => 'Muro',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Glass => 'info',
            self::Wall => 'gray',
        };
    }
}
