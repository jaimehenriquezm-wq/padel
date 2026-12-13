<?php

namespace App\Enums;


enum Side: string
{
    use EnumHelpers;

    case Drive = 'drive';
    case Backhand = 'reves';
    case Both = 'ambos';

    public function getLabel(): string
    {
        return match ($this) {
            self::Drive => 'Drive',
            self::Backhand => 'Revés',
            self::Both => 'Ambos',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Drive => 'gray',
            self::Backhand => 'gray',
            self::Both => 'gray',
        };
    }
}
