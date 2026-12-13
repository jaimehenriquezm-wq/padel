<?php

namespace App\Enums;


enum CoachPayMode: string
{
    use EnumHelpers;

    case Hourly = 'hourly';
    case PerDay = 'per_day';
    case PerClass = 'per_class';
    case Percentage = 'percentage';
    case CourtRent = 'court_rent';

    public function getLabel(): string
    {
        return match ($this) {
            self::Hourly => 'Por hora',
            self::PerDay => 'Por día trabajado',
            self::PerClass => 'Por clase o partido',
            self::Percentage => 'Porcentaje',
            self::CourtRent => 'Arrienda cancha',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Hourly => 'info',
            self::PerDay => 'info',
            self::PerClass => 'info',
            self::Percentage => 'warning',
            self::CourtRent => 'gray',
        };
    }
}
