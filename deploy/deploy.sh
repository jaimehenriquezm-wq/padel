#!/usr/bin/env bash
# Actualiza Padelea en el servidor desde GitHub (rama main).
# Uso en el servidor:  /var/www/padelea/deploy/deploy.sh
set -euo pipefail
cd /var/www/padelea

echo "→ Bajando cambios de GitHub"
git fetch --quiet origin main
git reset --hard --quiet origin/main

echo "→ Modo mantenimiento (evita páginas en blanco mientras se compila)"
# --render deja la página «Estamos actualizando» ya armada: se muestra aunque vendor o el build estén a medio cambiar.
php artisan down --retry=15 --render="errors::503" >/dev/null || true
trap "php artisan up >/dev/null" EXIT

echo "→ Dependencias PHP"
composer install --no-dev --optimize-autoloader --no-interaction --quiet

echo "→ Compilando el frontend"
npm ci --silent --no-audit --no-fund
npm run build --silent

echo "→ Migraciones y cachés"
php artisan migrate --force
php artisan optimize:clear >/dev/null
php artisan optimize >/dev/null
php artisan storage:link >/dev/null 2>&1 || true
php artisan up >/dev/null

sudo systemctl reload php8.4-fpm
sudo systemctl restart padelea-queue

echo "✓ Padelea actualizado a $(git log -1 --format='%h %s')"
