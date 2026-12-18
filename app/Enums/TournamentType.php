<?php

namespace App\Enums;

enum TournamentType: string
{
    use EnumHelpers;

    case Tournament = 'tournament';
    case Americano = 'americano';
    case League = 'league';
    case Interclub = 'interclub';

    public function getLabel(): string
    {
        return match ($this) {
            self::Tournament => 'Torneo',
            self::Americano => 'Americano',
            self::League => 'Liga',
            self::Interclub => 'Interclub',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Tournament => 'primary',
            self::Americano => 'success',
            self::League => 'info',
            self::Interclub => 'warning',
        };
    }
}
