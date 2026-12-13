<?php

namespace App\Enums;


enum CategoryFormat: string
{
    use EnumHelpers;

    case GroupsKnockout = 'groups_knockout';
    case Knockout = 'knockout';
    case RoundRobin = 'round_robin';
    case Americano = 'americano';
    case Mexicano = 'mexicano';
    case FixedAmericano = 'fixed_americano';

    public function getLabel(): string
    {
        return match ($this) {
            self::GroupsKnockout => 'Grupos + llave',
            self::Knockout => 'Eliminación directa',
            self::RoundRobin => 'Todos contra todos',
            self::Americano => 'Americano (parejas rotativas)',
            self::Mexicano => 'Mexicano',
            self::FixedAmericano => 'Americano por parejas fijas',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::GroupsKnockout => 'primary',
            self::Knockout => 'danger',
            self::RoundRobin => 'info',
            self::Americano => 'success',
            self::Mexicano => 'success',
            self::FixedAmericano => 'warning',
        };
    }
}
