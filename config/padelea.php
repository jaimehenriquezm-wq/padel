<?php

return [
    // Dominio base. Con valor, cada club se sirve en {slug}.dominio (ej. padelissimo.padelea.cl).
    // Vacío (local), los clubes se sirven en /c/{slug}.
    'domain' => env('PADELEA_DOMAIN'),

    // Claves de los usuarios de prueba que crea el seeder. En un servidor accesible desde internet
    // deben definirse en .env: las de ejemplo están escritas en el repositorio.
    'seed_password' => env('SEED_PASSWORD', 'padelea2026'),
    'seed_admin_password' => env('SEED_ADMIN_PASSWORD', env('SEED_PASSWORD', 'padelea2026')),
];
