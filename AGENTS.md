# Padelea — sistema multi-tenant para clubes de pádel

Plan de trabajo y decisiones: `PLAN.md` (marcar `[x]` al cerrar cada punto). Especificación funcional: https://claude.ai/artifact/7weJpBWy8PRb8DvBa1FZq3

## Stack
- Laravel 13 · Inertia 2 · React 19 + TypeScript · Tailwind 4 · componentes estilo shadcn/ui en `resources/js/components/ui`.
- SQLite en local y en pruebas (`database/database.sqlite`, `:memory:`); MySQL en producción.

## Convenciones
- Todo texto visible en español de Chile, sin voseo. Dinero en enteros CLP (`App\Support\Money::clp`).
- Multi-tenant: toda tabla operativa lleva `club_id` y su modelo usa `App\Models\Concerns\BelongsToClub`.
  El club activo vive en `App\Support\CurrentClub`; con club activo, las consultas se filtran solas.
  En servicios que reciben un `Club` explícito usar `withoutGlobalScopes()->where('club_id', …)`.
- Reglas de negocio en `app/Services`; lanzan `App\Exceptions\BusinessRuleException` con un mensaje listo para mostrar.
- Enums en `app/Enums` con `getLabel()` y `getColor()`; `::options()` para selects.
- Los controladores son delgados: validan, llaman al servicio y devuelven una página Inertia.

## Comandos
- `composer dev` levanta servidor, cola y Vite.
- `php artisan test` corre las pruebas.
- `php artisan migrate:fresh --seed` recrea la base con el club piloto Padelíssimo.
