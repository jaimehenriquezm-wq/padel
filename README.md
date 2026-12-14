# Padelea

Sistema multi-tenant para clubes de pádel: reservas (también en línea), caja y rendiciones, profesores, sanciones disciplinarias, torneos y americanos con llaves y resultados en vivo, ranking y reportes por cancha.

Cada club tiene su sitio público y su panel en su propio subdominio: `padelissimo.padelea.cl`.

- Plan de trabajo: [`PLAN.md`](PLAN.md)
- Convenciones para desarrollar: [`AGENTS.md`](AGENTS.md)
- Especificación funcional: https://claude.ai/artifact/7weJpBWy8PRb8DvBa1FZq3

## Stack

Laravel 13 (PHP 8.4 o superior) · Inertia 2 · React 19 + TypeScript · Tailwind 4 · SQLite en local, MySQL 8 en producción.

## Instalación local

```bash
composer install
npm install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate:fresh --seed
php artisan storage:link
composer dev            # servidor, cola y Vite
```

Abre http://localhost:8000. En local no hay subdominios: cada club vive en `/c/{slug}`. Por ejemplo, http://localhost:8000/c/padelissimo y su panel en `/c/padelissimo/admin`.

### Usuarios de prueba

La contraseña de todos es `padelea2026`.

| Usuario | Rol |
|---|---|
| admin@padelea.cl | Superadministrador de la plataforma (`/plataforma`) |
| dueno@padelissimo.cl | Dueño de Padelíssimo |
| encargado@padelissimo.cl | Encargado (administrador) |
| recepcion@padelissimo.cl | Recepción y organizador de torneos |
| profe1@padelissimo.cl, profe2@padelissimo.cl | Profesores |
| jugador1@example.com … jugador32@example.com | Jugadores (los 10 primeros son socios) |
| demo@padelea.cl | Dueña de un segundo club, para probar el aislamiento entre clubes |

### Club de prueba

El club de prueba es **Padelíssimo** (Quilpué). Su dirección, contacto, horario (7:30 a 21:30), logo y colores vienen de padelissimo.cl.

Hay datos que el club todavía no confirma, así que el seeder trae valores de ejemplo:
- cantidad y tipo de canchas;
- tarifas;
- profesores;
- reglamento.

Están en `database/seeders/DatabaseSeeder.php`. Las reservas, pagos y torneos del seeder también son de demostración.

### Pruebas

```bash
php artisan test
```

## Despliegue en producción

### 1. DNS y certificado comodín

- Registro `A` para `padelea.cl` y otro para `*.padelea.cl`, ambos apuntando al servidor.
- Certificado SSL comodín para `*.padelea.cl` y `padelea.cl`. Con Let's Encrypt necesita validación DNS (desafío `dns-01`), por ejemplo `certbot certonly --manual --preferred-challenges dns -d padelea.cl -d '*.padelea.cl'`, o el plugin del proveedor DNS para que se renueve solo.

### 2. Servidor web

Un único virtual host que atiende `padelea.cl` y `*.padelea.cl`, con raíz en `public/`. Ejemplo para Nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name padelea.cl *.padelea.cl;
    root /var/www/padelea/public;
    index index.php;

    ssl_certificate     /etc/letsencrypt/live/padelea.cl/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/padelea.cl/privkey.pem;

    location / { try_files $uri $uri/ /index.php?$query_string; }
    location ~ \.php$ {
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
    }
}
```

### 3. `.env` de producción

```dotenv
APP_NAME=Padelea
APP_ENV=production
APP_DEBUG=false
APP_URL=https://padelea.cl
APP_TIMEZONE=America/Santiago
PADELEA_DOMAIN=padelea.cl          # activa el modo subdominio ({club}.padelea.cl)
SESSION_DOMAIN=.padelea.cl         # la sesión sirve en todos los subdominios
DB_CONNECTION=mysql
DB_DATABASE=padelea
DB_USERNAME=...
DB_PASSWORD=...
QUEUE_CONNECTION=database
APP_LOCALE=es
MAIL_MAILER=smtp
MAIL_HOST=smtp-relay.brevo.com
MAIL_PORT=587
MAIL_USERNAME=...@smtp-brevo.com   # Brevo → SMTP y API → pestaña SMTP
MAIL_PASSWORD=...                  # una «clave SMTP» de Brevo (no la clave de la cuenta)
MAIL_FROM_ADDRESS=no-responder@padelea.cl
MAIL_FROM_NAME=Padelea
```

**Correo con Brevo.** En Brevo hay que *autenticar el dominio* `padelea.cl` (Remitentes, dominios e IP dedicadas → Dominios): Brevo entrega
registros DKIM, un TXT de verificación y una sugerencia de DMARC que se agregan en el DNS. Sin eso los correos llegan a spam o se rechazan.
`MAIL_FROM_ADDRESS` debe ser de ese dominio. Para probar: `php artisan padelea:probar-correo tu@correo.cl`.

Correos que envía el sistema: confirmación de correo al registrarse, recuperación de contraseña, aviso de contraseña cambiada,
invitación a crear clave, reserva confirmada/cancelada, recordatorio, inscripción a torneo y sanciones.

### 4. Publicar

```bash
composer install --no-dev --optimize-autoloader
npm ci && npm run build
php artisan migrate --force
php artisan storage:link
php artisan config:cache && php artisan route:cache && php artisan view:cache
```

Hay que dejar corriendo dos cosas:
- el programador de tareas, que cada 15 minutos cierra las reservas terminadas: `* * * * * cd /var/www/padelea && php artisan schedule:run >> /dev/null 2>&1`;
- un worker de la cola para los correos (con Supervisor o systemd): `php artisan queue:work --tries=3`.

### 5. Crear un club nuevo

Entra como superadministrador a `https://padelea.cl/plataforma`, crea el club con su slug (el slug define el subdominio) y los datos del dueño. El dueño entra en `https://{slug}.padelea.cl/admin`.

## Fase 2: pago en línea con Flow

Cada club cobra con su propia cuenta Flow. La tabla `clubs` ya tiene `flow_api_key` y `flow_secret_key` (cifradas) y `flow_sandbox`. Los pagos tienen `external_id` y `gateway_payload` para la conciliación. Ver `PLAN.md`, sección Fase 2.
