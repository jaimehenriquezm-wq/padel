<?php

namespace App\Enums;


enum Role: string
{
    use EnumHelpers;

    case Owner = 'dueno';
    case Admin = 'admin';
    case Reception = 'recepcion';
    case Organizer = 'organizador';
    case Coach = 'profesor';
    case Player = 'jugador';

    public function getLabel(): string
    {
        return match ($this) {
            self::Owner => 'Dueño',
            self::Admin => 'Administrador / encargado',
            self::Reception => 'Recepción',
            self::Organizer => 'Organizador de torneos',
            self::Coach => 'Profesor',
            self::Player => 'Jugador',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Owner => 'success',
            self::Admin => 'danger',
            self::Reception => 'warning',
            self::Organizer => 'info',
            self::Coach => 'primary',
            self::Player => 'gray',
        };
    }
}
