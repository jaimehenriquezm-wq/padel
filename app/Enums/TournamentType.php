<?php

namespace App\Enums;


enum TournamentType: string
{
    use EnumHelpers;

    case Tournament = 'tournament';
    case Americano = 'americano';
    case League = 'league';

    public function getLabel(): string
    {
        return match ($this) {
            self::Tournament => 'Torneo',
            self::Americano => 'Americano',
            self::League => 'Liga',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Tournament => 'primary',
            self::Americano => 'success',
            self::League => 'info',
        };
    }
}
