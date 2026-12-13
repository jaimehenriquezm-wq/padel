<?php

namespace App\Enums;


enum MatchStatus: string
{
    use EnumHelpers;

    case Pending = 'pending';
    case Scheduled = 'scheduled';
    case InPlay = 'in_play';
    case Finished = 'finished';
    case Walkover = 'walkover';
    case Retired = 'retired';
    case Bye = 'bye';

    public function getLabel(): string
    {
        return match ($this) {
            self::Pending => 'Por definir',
            self::Scheduled => 'Programado',
            self::InPlay => 'En juego',
            self::Finished => 'Finalizado',
            self::Walkover => 'W.O.',
            self::Retired => 'Retiro',
            self::Bye => 'Pasa directo',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Pending => 'gray',
            self::Scheduled => 'info',
            self::InPlay => 'warning',
            self::Finished => 'success',
            self::Walkover => 'danger',
            self::Retired => 'danger',
            self::Bye => 'gray',
        };
    }
}
