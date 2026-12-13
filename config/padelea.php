<?php

return [
    // Dominio base. Con valor, cada club se sirve en {slug}.dominio (ej. padelissimo.padelea.cl).
    // Vacío (local), los clubes se sirven en /c/{slug}.
    'domain' => env('PADELEA_DOMAIN'),
];
