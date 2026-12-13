<?php

namespace App\Enums;


enum StageReached: string
{
    use EnumHelpers;

    case Champion = 'champion';
    case Finalist = 'finalist';
    case Semifinal = 'semifinal';
    case Quarterfinal = 'quarterfinal';
    case RoundOf16 = 'round_of_16';
    case Group = 'group';
    case Participation = 'participation';

    public function getLabel(): string
    {
        return match ($this) {
            self::Champion => 'Campeón',
            self::Finalist => 'Finalista',
            self::Semifinal => 'Semifinal',
            self::Quarterfinal => 'Cuartos de final',
            self::RoundOf16 => 'Octavos de final',
            self::Group => 'Fase de grupos',
            self::Participation => 'Participación',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Champion => 'success',
            self::Finalist => 'primary',
            self::Semifinal => 'info',
            self::Quarterfinal => 'info',
            self::RoundOf16 => 'gray',
            self::Group => 'gray',
            self::Participation => 'gray',
        };
    }
}
