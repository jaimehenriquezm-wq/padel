<?php

namespace App\Enums;


enum TournamentStatus: string
{
    use EnumHelpers;

    case Draft = 'draft';
    case Registration = 'registration';
    case InProgress = 'in_progress';
    case Finished = 'finished';
    case Cancelled = 'cancelled';

    public function getLabel(): string
    {
        return match ($this) {
            self::Draft => 'Borrador',
            self::Registration => 'Inscripciones abiertas',
            self::InProgress => 'En juego',
            self::Finished => 'Finalizado',
            self::Cancelled => 'Cancelado',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Draft => 'gray',
            self::Registration => 'info',
            self::InProgress => 'warning',
            self::Finished => 'success',
            self::Cancelled => 'danger',
        };
    }
}
