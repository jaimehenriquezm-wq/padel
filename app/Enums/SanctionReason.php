<?php

namespace App\Enums;

/** Motivos disciplinarios: conducta dentro y fuera de la cancha. */
enum SanctionReason: string
{
    use EnumHelpers;

    case Unsporting = 'unsporting';
    case VerbalAggression = 'verbal_aggression';
    case PhysicalAggression = 'physical_aggression';
    case Threats = 'threats';
    case Damage = 'damage';
    case Rules = 'rules';
    case Other = 'other';

    public function getLabel(): string
    {
        return match ($this) {
            self::Unsporting => 'Conducta antideportiva',
            self::VerbalAggression => 'Agresión verbal',
            self::PhysicalAggression => 'Agresión física',
            self::Threats => 'Amenazas o intimidación',
            self::Damage => 'Daño a instalaciones',
            self::Rules => 'Incumplimiento del reglamento',
            self::Other => 'Otro',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::PhysicalAggression, self::Threats => 'danger',
            self::VerbalAggression, self::Damage => 'warning',
            default => 'gray',
        };
    }
}
