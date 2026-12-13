<?php

namespace App\Enums;


enum ReservationStatus: string
{
    use EnumHelpers;

    case Pending = 'pending';
    case Confirmed = 'confirmed';
    case Played = 'played';
    case Cancelled = 'cancelled';
    case LateCancelled = 'late_cancelled';
    case NoShow = 'no_show';

    public function getLabel(): string
    {
        return match ($this) {
            self::Pending => 'Pendiente de pago',
            self::Confirmed => 'Confirmada',
            self::Played => 'Jugada',
            self::Cancelled => 'Cancelada',
            self::LateCancelled => 'Cancelada tarde',
            self::NoShow => 'No se presentó',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Pending => 'warning',
            self::Confirmed => 'info',
            self::Played => 'success',
            self::Cancelled => 'gray',
            self::LateCancelled => 'danger',
            self::NoShow => 'danger',
        };
    }
}
