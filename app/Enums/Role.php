<?php

namespace App\Enums;


enum Role: string
{
    use EnumHelpers;

    case Admin = 'admin';
    case Reception = 'recepcion';
    case Organizer = 'organizador';
    case Coach = 'profesor';
    case Player = 'jugador';

    public function getLabel(): string
    {
        return match ($this) {
            self::Admin => 'Administrador',
            self::Reception => 'Recepción',
            self::Organizer => 'Organizador de torneos',
            self::Coach => 'Profesor',
            self::Player => 'Jugador',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Admin => 'danger',
            self::Reception => 'warning',
            self::Organizer => 'info',
            self::Coach => 'primary',
            self::Player => 'gray',
        };
    }
}
