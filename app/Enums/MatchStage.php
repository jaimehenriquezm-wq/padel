<?php

namespace App\Enums;


enum MatchStage: string
{
    use EnumHelpers;

    case Group = 'group';
    case Knockout = 'knockout';
    case Consolation = 'consolation';
    case Americano = 'americano';

    public function getLabel(): string
    {
        return match ($this) {
            self::Group => 'Fase de grupos',
            self::Knockout => 'Llave',
            self::Consolation => 'Consolación',
            self::Americano => 'Ronda',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Group => 'info',
            self::Knockout => 'primary',
            self::Consolation => 'warning',
            self::Americano => 'success',
        };
    }
}
