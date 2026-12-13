<?php

namespace App\Enums;


enum RegistrationStatus: string
{
    use EnumHelpers;

    case Pending = 'pending';
    case Confirmed = 'confirmed';
    case Waitlist = 'waitlist';
    case Withdrawn = 'withdrawn';

    public function getLabel(): string
    {
        return match ($this) {
            self::Pending => 'Preinscrito',
            self::Confirmed => 'Confirmado',
            self::Waitlist => 'Lista de espera',
            self::Withdrawn => 'Retirado',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Pending => 'warning',
            self::Confirmed => 'success',
            self::Waitlist => 'info',
            self::Withdrawn => 'gray',
        };
    }
}
