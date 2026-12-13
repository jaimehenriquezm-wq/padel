<?php

namespace App\Enums;


enum PlayerGender: string
{
    use EnumHelpers;

    case Male = 'male';
    case Female = 'female';

    public function getLabel(): string
    {
        return match ($this) {
            self::Male => 'Masculino',
            self::Female => 'Femenino',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Male => 'info',
            self::Female => 'danger',
        };
    }
}
