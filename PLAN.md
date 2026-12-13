# Plan de trabajo — Sistema de gestión para clubes de pádel

Especificación: https://claude.ai/artifact/7weJpBWy8PRb8DvBa1FZq3

**Fase 1 (ahora):** todo el sistema, listo para operar, salvo el pago en línea.
**Fase 2 (en un par de semanas):** pago en línea con Flow (flow.cl).

Cada etapa termina con sus pruebas pasando y un commit. Se marca `[x]` al cerrar cada punto.

## Decisiones técnicas

| Tema | Decisión |
| --- | --- |
| Stack | Laravel 13 (backend) + Inertia + React 19 + TypeScript + Tailwind 4 + componentes estilo shadcn/ui. Sin Filament: interfaz propia, rápida y a medida |
| Base de datos | SQLite en desarrollo y pruebas; MySQL 8 en producción |
| Dominio | Plataforma en `padelea.cl`; cada club en su subdominio (`padelissimo.padelea.cl`). En local, rutas `/c/{club}`. Requiere DNS y SSL comodín en el hosting |
| Multi-tenant | Una base, columna `club_id` en cada tabla operativa; trait `BelongsToClub` con scope global según el club activo |
| Áreas | Plataforma (superadmin) · Gestión del club (admin, recepción, organizador) · Sitio público del club · Cuenta del jugador/profesor |
| Roles | Por club, en `club_user`: admin, recepcion, organizador, profesor, jugador. Varios roles y varios clubes por usuario |
| Reservas en línea | Desde la v1: el jugador reserva con su cuenta y paga en el club. El pago en línea llega en la fase 2 |
| Pagos | Tabla `payments` con `method` y `external_id`. Flow (flow.cl) en la fase 2, **con cuenta propia de cada club** (credenciales cifradas en `clubs`) |
| Sanciones | Disciplinarias: conducta antideportiva, agresiones, amenazas, daños. Las aplica el admin; sin bloqueos automáticos |
| Boleta electrónica | No se implementa por ahora |
| Dinero | Enteros en CLP |
| Zona horaria | `America/Santiago` |
| Club piloto | Padelíssimo (padelissimo.cl): 2 canchas techadas y 1 al aire libre |

## Etapas de la Fase 1

### Etapa 0 — Base del proyecto
- [x] Laravel 13 + Inertia + React + Tailwind, `.env.example`
- [ ] Locale `es`, zona horaria, formato CLP
- [ ] AGENTS.md con convenciones del proyecto

### Etapa 1 — Multi-tenant, usuarios y roles
- [ ] Modelo `Club` con ficha completa (identidad, contacto, ubicación, redes, operación, plan, estado)
- [ ] `User` (RUT, teléfono, superadmin) y pivote `club_user` (roles, categoría, socio, lado, notas)
- [ ] Trait `BelongsToClub` (asigna y filtra `club_id`)
- [ ] Plataforma: CRUD de clubes, alta del administrador inicial, suspender club
- [ ] Resolución del club por subdominio (producción) o ruta (local) y permisos por rol
- [ ] Gestión de usuarios del club (crear, roles, ficha de jugador y de profesor)
- [ ] Ficha del club editable por su administrador (logo, colores, redes, políticas)

### Etapa 2 — Canchas, horarios y tarifas
- [ ] Canchas (tipo, cristal/muro, techada, luz, estado, duraciones, orden)
- [ ] Horario del club por día y feriados/días especiales
- [ ] Tarifas por cancha, días, franja, duración y tipo de cliente, con vigencia
- [ ] Bloqueos de cancha (mantención, evento, torneo, clase)
- [ ] `PricingService` con pruebas

### Etapa 3 — Reservas
- [ ] Modelo `Reservation` + participantes + estados (pendiente, confirmada, jugada, cancelada, cancelada tarde, no se presentó)
- [ ] Validación de choques (reservas, bloqueos, horario del club)
- [ ] Grilla diaria (canchas × horas) en el panel: crear, ver, mover, cancelar
- [ ] Turnos fijos (series recurrentes)
- [ ] Políticas: anticipación máxima, plazo de cancelación, máximo de reservas activas
- [ ] Marcar jugada / no se presentó; cierre automático de turnos pasados

### Etapa 4 — Caja, pagos y gastos
- [ ] `Payment` (efectivo, transferencia, débito, crédito, cuenta corriente; `external_id` para Flow)
- [ ] Abono / pago total / saldo de reservas e inscripciones
- [ ] Apertura y cierre de caja con arqueo por medio de pago
- [ ] Ventas de mesón (concepto + monto)
- [ ] Gastos por categoría
- [ ] Saldos pendientes por jugador

### Etapa 5 — Disciplina y suspensiones
- [ ] `Sanction` disciplinaria (amonestación, temporal, indefinida; alcance club/reservas/torneos; motivo de conducta)
- [ ] `SanctionGuard`: bloquea reservas, inscripciones y parejas
- [ ] Levantamiento manual con motivo y vencimiento automático por fecha
- [ ] Historial disciplinario en la ficha del jugador

### Etapa 6 — Profesores y clases
- [ ] Perfil de profesor (modalidad: por hora, por clase, porcentaje, arriendo; valor)
- [ ] Clases como reservas tipo `clase` con profesor y alumnos, asistencia
- [ ] Grupos/escuelas con horario fijo
- [ ] Liquidaciones por período, ajustes y registro de pago (egreso de caja)

### Etapa 7 — Campeonatos y americanos
- [ ] `Tournament`, `TournamentCategory` (nivel, género, cupo, precio, formato, reglas de partido y desempate)
- [ ] Inscripciones (pareja / individual / busco pareja), lista de espera, pagos
- [ ] Sorteo de parejas (busco pareja, equilibradas)
- [ ] Generador americano (rotación de compañeros y rivales, descansos) y mexicano (por tabla)
- [ ] Grupos (todos contra todos) con tabla y desempates
- [ ] Llaves (8/16/32, cabezas de serie por ranking, byes, sin cruces del mismo grupo, consolación)
- [ ] Partidos: programación cancha/hora sin choques, bloqueo automático de canchas
- [ ] Resultados por set, W.O., retiro, avance automático de la llave
- [ ] Registro de sorteos y auditoría; cierre del torneo

### Etapa 8 — Ranking
- [ ] Tabla de puntos configurable por club y tipo
- [ ] Asignación al cerrar torneo, caducidad (12 meses por defecto)
- [ ] Ranking por categoría y género; sugerencia de cambio de categoría

### Etapa 9 — Sitio público del club
- [ ] Inicio del club (logo, colores, datos, redes, WhatsApp)
- [ ] Lista de torneos (en curso, próximos, finalizados)
- [ ] Detalle del torneo: categorías, inscritos, grupos con tablas, llave gráfica
- [ ] Detalle de partido: parejas, cancha, hora, marcador por set, estado
- [ ] Programación del día y resultados en vivo (polling)
- [ ] Ranking público
- [ ] Vista TV a pantalla completa

### Etapa 10 — Reportes y panel de inicio
- [ ] Panel: ingreso de hoy, ocupación de hoy, próximas reservas, caja abierta
- [ ] Rendimiento por cancha (reservas/día, horas, ocupación, ingreso, ingreso por hora disponible, ranking)
- [ ] Mapa de calor día × hora
- [ ] Ingresos por concepto y medio de pago; descuentos y cortesías
- [ ] Profesores (horas, monto, pagado/pendiente)
- [ ] Jugadores (frecuentes, inactivos, cancelaciones, nuevos)
- [ ] Resultado del período; exportación a Excel/CSV

### Etapa 11 — Notificaciones y auditoría
- [ ] Correos: reserva creada/cancelada, recordatorio, inscripción, sanción, invitación
- [ ] Botón «enviar por WhatsApp» con mensaje armado
- [ ] Registro de auditoría (precios, descuentos, cancelaciones, sorteos, sanciones)

### Etapa 12 — Portal del jugador y del profesor
- [ ] Reserva en línea del jugador (disponibilidad, reglas del club, pago en el club)
- [ ] Mis reservas, mis inscripciones, mi ranking, sanción vigente
- [ ] Profesor: agenda, alumnos, horas y liquidaciones

### Etapa 13 — Datos de demostración, QA y despliegue
- [ ] Seeder con un club demo completo (canchas, usuarios, reservas, torneo en curso)
- [ ] Pruebas de los servicios críticos (precios, choques, sorteos, llaves, desempates, sanciones)
- [ ] Revisión de permisos por rol y aislamiento entre clubes
- [ ] README de instalación y despliegue

## Fase 2 — Pago en línea con Flow
- [ ] Credenciales Flow de cada club (cuenta propia; campos ya creados y cifrados)
- [ ] Pago en línea al reservar (reserva retenida unos minutos)
- [ ] Inscripción en línea con pago
- [ ] Webhook de confirmación, conciliación y reembolsos
