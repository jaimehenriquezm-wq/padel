<?php

namespace App\Enums;

enum ExpenseCategory: string
{
    use EnumHelpers;

    // Fijos
    case Rent = 'rent';
    case Salaries = 'salaries';
    case Internet = 'internet';
    case Phone = 'phone';
    case Software = 'software';
    case Insurance = 'insurance';
    case Accounting = 'accounting';
    case Security = 'security';
    // Variables
    case Electricity = 'electricity';
    case Water = 'water';
    case Gas = 'gas';
    case Maintenance = 'maintenance';
    case Cleaning = 'cleaning';
    case Supplies = 'supplies';
    case Stock = 'stock';
    case Coaches = 'coaches';
    case Marketing = 'marketing';
    case Other = 'other';

    public function getLabel(): string
    {
        return match ($this) {
            self::Rent => 'Arriendo del local',
            self::Salaries => 'Sueldos',
            self::Internet => 'Internet',
            self::Phone => 'Telefonía',
            self::Software => 'Sistemas y suscripciones',
            self::Insurance => 'Seguros',
            self::Accounting => 'Contabilidad',
            self::Security => 'Seguridad y alarma',
            self::Electricity => 'Luz',
            self::Water => 'Agua',
            self::Gas => 'Gas',
            self::Maintenance => 'Mantención de canchas',
            self::Cleaning => 'Aseo',
            self::Supplies => 'Insumos',
            self::Stock => 'Mercadería para venta',
            self::Coaches => 'Pago a profesores',
            self::Marketing => 'Publicidad',
            self::Other => 'Otro',
        };
    }

    public function getColor(): string
    {
        return $this->kind() === ExpenseKind::Fixed ? 'info' : 'warning';
    }

    /** Tipo sugerido al elegir la categoría (el usuario puede cambiarlo). */
    public function kind(): ExpenseKind
    {
        return match ($this) {
            self::Rent, self::Salaries, self::Internet, self::Phone, self::Software,
            self::Insurance, self::Accounting, self::Security => ExpenseKind::Fixed,
            default => ExpenseKind::Variable,
        };
    }

    /** Para los selects: incluye el tipo sugerido. */
    public static function optionsWithKind(): array
    {
        return array_map(fn (self $c) => ['value' => $c->value, 'label' => $c->getLabel(), 'kind' => $c->kind()->value], self::cases());
    }
}
