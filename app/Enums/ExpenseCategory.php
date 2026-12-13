<?php

namespace App\Enums;


enum ExpenseCategory: string
{
    use EnumHelpers;

    case Electricity = 'electricity';
    case Water = 'water';
    case Maintenance = 'maintenance';
    case Salaries = 'salaries';
    case Coaches = 'coaches';
    case Rent = 'rent';
    case Supplies = 'supplies';
    case Marketing = 'marketing';
    case Other = 'other';

    public function getLabel(): string
    {
        return match ($this) {
            self::Electricity => 'Luz',
            self::Water => 'Agua',
            self::Maintenance => 'Mantención de canchas',
            self::Salaries => 'Sueldos',
            self::Coaches => 'Pago a profesores',
            self::Rent => 'Arriendo del local',
            self::Supplies => 'Insumos',
            self::Marketing => 'Publicidad',
            self::Other => 'Otro',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Electricity => 'gray',
            self::Water => 'gray',
            self::Maintenance => 'gray',
            self::Salaries => 'gray',
            self::Coaches => 'gray',
            self::Rent => 'gray',
            self::Supplies => 'gray',
            self::Marketing => 'gray',
            self::Other => 'gray',
        };
    }
}
