<?php

namespace App\Enums;

/** Categorías del catálogo de productos del club. */
enum ProductCategory: string
{
    use EnumHelpers;

    case Rental = 'rental';
    case Balls = 'balls';
    case Equipment = 'equipment';
    case Drinks = 'drinks';
    case Food = 'food';
    case Apparel = 'apparel';
    case Other = 'other';

    public function getLabel(): string
    {
        return match ($this) {
            self::Rental => 'Arriendos',
            self::Balls => 'Pelotas',
            self::Equipment => 'Paletas y accesorios',
            self::Drinks => 'Bebidas',
            self::Food => 'Comida y snacks',
            self::Apparel => 'Ropa',
            self::Other => 'Otros',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Rental => 'info',
            self::Balls => 'warning',
            self::Equipment => 'primary',
            self::Drinks => 'success',
            self::Food => 'warning',
            self::Apparel => 'gray',
            self::Other => 'gray',
        };
    }

    /** Un arriendo no se agota: por defecto no lleva stock. */
    public function tracksStockByDefault(): bool
    {
        return $this !== self::Rental;
    }
}
