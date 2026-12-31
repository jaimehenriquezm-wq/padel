<?php

namespace App\Support;

/** Los nombres de personas se guardan siempre en mayúsculas y sin espacios de más, para que las listas se vean ordenadas. */
class PersonName
{
    public static function format(?string $name): ?string
    {
        if ($name === null) {
            return null;
        }
        $name = trim(preg_replace('/\s+/u', ' ', $name) ?? $name);

        // Sin nombre se guarda a veces el correo: ese se deja como está.
        return str_contains($name, '@') ? $name : mb_strtoupper($name, 'UTF-8');
    }
}
