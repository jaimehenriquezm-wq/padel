<?php

namespace App\Enums;


enum ClubStatus: string
{
    use EnumHelpers;

    case Trial = 'trial';
    case Active = 'active';
    case Suspended = 'suspended';

    public function getLabel(): string
    {
        return match ($this) {
            self::Trial => 'En prueba',
            self::Active => 'Activo',
            self::Suspended => 'Suspendido',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Trial => 'info',
            self::Active => 'success',
            self::Suspended => 'danger',
        };
    }
}
