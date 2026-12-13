<?php

namespace App\Enums;


enum CategoryGender: string
{
    use EnumHelpers;

    case Male = 'male';
    case Female = 'female';
    case Mixed = 'mixed';
    case Open = 'open';

    public function getLabel(): string
    {
        return match ($this) {
            self::Male => 'Masculino',
            self::Female => 'Femenino',
            self::Mixed => 'Mixto',
            self::Open => 'Libre',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Male => 'info',
            self::Female => 'danger',
            self::Mixed => 'warning',
            self::Open => 'gray',
        };
    }
}
