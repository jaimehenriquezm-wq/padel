<?php

namespace App\Enums;


enum SanctionScope: string
{
    use EnumHelpers;

    case All = 'all';
    case Reservations = 'reservations';
    case Tournaments = 'tournaments';

    public function getLabel(): string
    {
        return match ($this) {
            self::All => 'Todo el club',
            self::Reservations => 'Solo reservas',
            self::Tournaments => 'Solo torneos',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::All => 'danger',
            self::Reservations => 'warning',
            self::Tournaments => 'warning',
        };
    }
}
