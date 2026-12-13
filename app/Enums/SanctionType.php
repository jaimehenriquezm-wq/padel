<?php

namespace App\Enums;

enum SanctionType: string
{
    use EnumHelpers;

    case Warning = 'warning';
    case Temporary = 'temporary';
    case Indefinite = 'indefinite';

    public function getLabel(): string
    {
        return match ($this) {
            self::Warning => 'Amonestación',
            self::Temporary => 'Suspensión temporal',
            self::Indefinite => 'Suspensión indefinida',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Warning => 'gray',
            self::Temporary => 'warning',
            self::Indefinite => 'danger',
        };
    }
}
