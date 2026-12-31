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
- [x] Locale `es`, zona horaria, formato CLP
- [x] AGENTS.md con convenciones del proyecto

### Etapa 1 — Multi-tenant, usuarios y roles
- [x] Modelo `Club` con ficha completa (identidad, contacto, ubicación, redes, operación, plan, estado)
- [x] `User` (RUT, teléfono, superadmin) y pivote `club_user` (roles, categoría, socio, lado, notas)
- [x] Trait `BelongsToClub` (asigna y filtra `club_id`)
- [x] Plataforma: CRUD de clubes, alta del administrador inicial, suspender club
- [x] Resolución del club por subdominio (producción) o ruta (local) y permisos por rol
- [x] Gestión de usuarios del club (crear, roles, ficha de jugador y de profesor)
- [x] Ficha del club editable por su administrador (logo, colores, redes, políticas)

### Etapa 2 — Canchas, horarios y tarifas
- [x] Canchas (tipo, cristal/muro, techada, luz, estado, duraciones, orden)
- [x] Horario del club por día y feriados/días especiales
- [x] Tarifas por cancha, días, franja, duración y tipo de cliente, con vigencia
- [x] Bloqueos de cancha (mantención, evento, torneo, clase)
- [x] `PricingService` con pruebas

### Etapa 3 — Reservas
- [x] Modelo `Reservation` + participantes + estados (pendiente, confirmada, jugada, cancelada, cancelada tarde, no se presentó)
- [x] Validación de choques (reservas, bloqueos, horario del club)
- [x] Grilla diaria (canchas × horas) en el panel: crear, ver, mover, cancelar
- [x] Turnos fijos (series recurrentes)
- [x] Políticas: anticipación máxima, plazo de cancelación, máximo de reservas activas
- [x] Marcar jugada / no se presentó; cierre automático de turnos pasados

### Etapa 4 — Caja, pagos y gastos
- [x] `Payment` (efectivo, transferencia, débito, crédito, cuenta corriente; `external_id` para Flow)
- [x] Abono / pago total / saldo de reservas e inscripciones
- [x] Apertura y cierre de caja con arqueo por medio de pago
- [x] Ventas de mesón (concepto + monto)
- [x] Gastos por categoría
- [x] Saldos pendientes por jugador

### Etapa 5 — Disciplina y suspensiones
- [x] `Sanction` disciplinaria (amonestación, temporal, indefinida; alcance club/reservas/torneos; motivo de conducta)
- [x] `SanctionGuard`: bloquea reservas, inscripciones y parejas
- [x] Levantamiento manual con motivo y vencimiento automático por fecha
- [x] Historial disciplinario en la ficha del jugador

### Etapa 6 — Profesores y clases
- [x] Perfil de profesor (modalidad: por hora, por clase, porcentaje, arriendo; valor)
- [x] Clases como reservas tipo `clase` con profesor y alumnos, asistencia
- [x] Grupos/escuelas con horario fijo
- [x] Liquidaciones por período, ajustes y registro de pago (egreso de caja)

### Etapa 7 — Campeonatos y americanos
- [x] `Tournament`, `TournamentCategory` (nivel, género, cupo, precio, formato, reglas de partido y desempate)
- [x] Inscripciones (pareja / individual / busco pareja), lista de espera, pagos
- [x] Sorteo de parejas (busco pareja, equilibradas)
- [x] Generador americano (rotación de compañeros y rivales, descansos) y mexicano (por tabla)
- [x] Grupos (todos contra todos) con tabla y desempates
- [x] Llaves (8/16/32, cabezas de serie por ranking, byes, sin cruces del mismo grupo, consolación)
- [x] Partidos: programación cancha/hora sin choques, bloqueo automático de canchas
- [x] Resultados por set, W.O., retiro, avance automático de la llave
- [x] Registro de sorteos y auditoría; cierre del torneo

### Etapa 8 — Ranking
- [x] Tabla de puntos configurable por club y tipo
- [x] Asignación al cerrar torneo, caducidad (12 meses por defecto)
- [x] Ranking por categoría y género; sugerencia de cambio de categoría

### Etapa 9 — Sitio público del club
- [x] Inicio del club (logo, colores, datos, redes, WhatsApp)
- [x] Lista de torneos (en curso, próximos, finalizados)
- [x] Detalle del torneo: categorías, inscritos, grupos con tablas, llave gráfica
- [x] Detalle de partido: parejas, cancha, hora, marcador por set, estado
- [x] Programación del día y resultados en vivo (polling)
- [x] Ranking público
- [x] Vista TV a pantalla completa

### Etapa 10 — Reportes y panel de inicio
- [x] Panel: ingreso de hoy, ocupación de hoy, próximas reservas, caja abierta
- [x] Rendimiento por cancha (reservas/día, horas, ocupación, ingreso, ingreso por hora disponible, ranking)
- [x] Mapa de calor día × hora
- [x] Ingresos por concepto y medio de pago; descuentos y cortesías
- [x] Profesores (horas, monto, pagado/pendiente)
- [x] Jugadores (frecuentes, inactivos, cancelaciones, nuevos)
- [x] Resultado del período; exportación a Excel/CSV

### Etapa 11 — Notificaciones y auditoría
- [x] Correos: reserva creada/cancelada, inscripción, sanción
- [x] Correos: recordatorio de reserva e invitación a jugadores nuevos
- [x] Botón «enviar por WhatsApp» con mensaje armado
- [x] Registro de auditoría (precios, descuentos, cancelaciones, sorteos, sanciones)

### Etapa 12 — Portal del jugador y del profesor
- [x] Reserva en línea del jugador (disponibilidad, reglas del club, pago en el club)
- [x] Mis reservas, mis inscripciones, mi ranking, sanción vigente
- [x] Profesor: agenda, alumnos, horas y liquidaciones

### Etapa 13 — Datos de demostración, QA y despliegue
- [x] Seeder con un club demo completo (canchas, usuarios, reservas, torneo en curso)
- [x] Pruebas de los servicios críticos (precios, choques, sorteos, llaves, desempates, sanciones)
- [x] Revisión de permisos por rol y aislamiento entre clubes
- [x] README de instalación y despliegue

### Etapa 14 — Finanzas y personal (pedidos de la administración, 14/12/2026)
- [x] Gastos fijos y variables (categorías con tipo sugerido; copiar fijos del mes anterior)
- [x] Panel de Finanzas por período: ingresos, gastos, ventas de mesón y ganancia
- [x] Ventas asociadas a jugador (o cliente sin ficha), anotar a la cuenta, quién consume más y quién debe
- [x] Turnos del personal: agenda semanal, varias personas por turno, cobertura del horario, asistencia
- [x] Reporte de días trabajados por persona (con exportación CSV)
- [x] Perfiles configurables: 31 permisos por área, perfiles base editables (Dueño bloqueado), perfiles a medida
- [x] Seguridad de perfiles: nadie otorga lo que no tiene, siempre queda un dueño, cambios en la auditoría
- [x] Cuatro jugadores por cancha: cupos 1–4 con cobro, descuento o invitación por persona, invitados sin ficha
- [x] Partidos por armar: cupos libres en la grilla (2/4), filtro «Faltan jugadores» y el partido en la cuenta de cada jugador
- [x] Subdominio por club (padelissimo.padelea.cl) con SSL comodín; correo desde no-responder@padelea.cl (Brevo)
- [x] Agregar personal desde Turnos (alta con perfil preseleccionado)
- [x] Catálogo de productos y stock: precio sugerido en la venta, descuento automático, ingreso de mercadería (con gasto), ajuste por conteo, historial y alerta de poco stock (por defecto solo el Dueño)
- [x] Campeonatos en clubes externos: modalidad «Solo torneos» (acota permisos, menú y sitio público; sin reservas, caja ni productos). El dueño de un club Padelea da de alta el club externo desde «Clubes externos», queda como su dueño y lo gestiona con el selector de club; sus jugadores aparecen en el buscador del club externo y sus torneos se listan en «En otros clubes». La plataforma puede cambiar la modalidad de cualquier club.

## Fase 2 — Pago en línea con Flow
- [ ] Credenciales Flow de cada club (cuenta propia; campos ya creados y cifrados)
- [ ] Pago en línea al reservar (reserva retenida unos minutos)
- [ ] Inscripción en línea con pago
- [ ] Webhook de confirmación, conciliación y reembolsos

## Revisión completa antes de producción (15/12/2026)
- [x] Recorrido de todas las rutas con 8 perfiles (sin errores 500; todo ítem del menú abre)
- [x] Páginas de error en español (403, 404, 419, 429, 500) con «Ir al inicio» y «Volver»; sesión expirada recarga sola
- [x] Reservas y caja: cobrar cargo por cancelación tardía, terminar turno fijo, anular ventas (stock vuelve), recotizar al mover, reservas y cobros atómicos (sin dobles reservas ni sobrecobros), caja cuadra con reembolsos y cobros sin caja, horarios después de medianoche, botones según permisos
- [x] Torneos: consolación siempre termina, programación respeta el orden de rondas, marcador en vivo no reabre partidos, borrar llave final, emparejar a mano, cancelar inscripción propia, reembolsos de inscripciones, recalcular puntos, inscripción por categoría
- [x] Cuentas: el personal no cambia correo de cuentas ajenas ni desactiva al último dueño, «Eliminar mi cuenta» anonimiza o se bloquea, ingreso al club correcto (también en subdominio), clubes suspendidos con mensaje, correos fallidos no rompen el registro, auditoría de altas y cambios
- [x] Sitio público: horarios sin tarifa no se reservan, textos según modalidad, pantallas de acceso con salida, sin textos en inglés; jugador desactivado no reserva ni se inscribe

## Reglas de torneos de Gustavo (reunión 17/12/2026) — todas configurables por club

- [x] Restricciones horarias por pareja (al inscribirse y editables por el personal); el torneo puede desactivarlas.
- [x] Programación en varios días con jornadas, bloques libres para absorber atrasos y descanso mínimo.
- [x] Topes: se programa lo posible y cada partido sin horario trae hasta 3 sugerencias aplicables (pedir a la pareja más flexible, intercambiar, otro horario).
- [x] Asignación manual sin choques de jugadores; romper una restricción exige «Lo acordé con la pareja» (auditado).
- [x] Canchas de otros clubes sólo para un torneo (no aparecen en reservas, grilla ni tarifas).
- [x] Grupos de 3 que pasan a 4 cuando no cuadra; los mejores 1º pasan directo cuando la llave no es exacta (previa), con aviso previo.
- [x] Desempates ordenables por categoría; americanos: ganados → diferencia → enfrentamiento directo → puntos a favor.
- [x] Americano por tiempo: cronómetro por ronda, aviso «¡Tiempo!» con sonido en panel y TV, empates; rotación de canchas.
- [x] Categoría del jugador declarada al registrarse; elegibilidad por promedio de la pareja / cada jugador / sin control.
- [x] Bloqueo tras N títulos en una categoría (default 2), con «Subir» y «Desbloquear» en la ficha del socio.
- [x] Puntos de ranking escalados por cantidad de parejas (40/70/100 % por defecto).
- [x] Perfil público del jugador: foto, ranking, títulos, % ganados, % efectividad, gráfico de evolución y últimos partidos.
- [x] Ficha del torneo con lugar, premios, flyer y cómo se paga.
- [x] Asistente de 5 pasos para crear torneos con vista previa en palabras de cómo se jugará.
- [x] Inscripción en 4 pasos (categoría, pareja, horarios, confirmar) que no deja avanzar con una pareja no elegible.
- [x] «Mis partidos»: próximo partido, rivales con perfil, mi grupo y resultados, en el torneo y en Mi cuenta.

## Pedidos de Gustavo al probar (17/12/2026, tarde)
- [x] Eliminar torneo con confirmación (borra categorías, inscripciones, partidos, horarios y canchas externas; pide reembolsar pagos antes).
- [x] Un torneo finalizado no se elimina: se oculta del sitio («Ocultar del sitio» / «Mostrar en el sitio») y los puntos de ranking se mantienen.
- [x] Duplicar torneo: copia en borrador con datos y categorías, sin inscripciones.
- [x] Inscribir desde el panel a un jugador nuevo con nombre, correo, teléfono, categoría y género.
- [x] Correos a los jugadores: inscripción (con pareja, forma de pago y enlace), cuadro sorteado (rivales), horarios programados, cambio de horario y próximo rival en la llave; todos con enlace al torneo.
- [x] «Pagos» del torneo: planilla de todas las categorías con por cobrar / pagados / todos, cobro, recordatorio por WhatsApp y descarga CSV.
- [x] «Compartir inscripción»: enlace del torneo para publicar con el flyer (copiar, WhatsApp, ver como jugador).
- [x] Reserva solo por WhatsApp: con «Reservas en línea» apagado, el sitio no muestra horarios ni ocupación y «Reservar cancha» abre el WhatsApp del club.
- [x] «Eliminar reserva» en la ficha de la reserva (con confirmación; si tiene pagos, pide reembolsarlos antes).
- [x] Registro desde la portada de Padelea: pregunta el club (preelegido si hay uno) y la categoría, para que el jugador quede en la lista del club.
- [x] Categorías configurables por club (escalas por rama, p. ej. Varones 1ª–6ª y Damas A–D) en registro, inscripción, fichas y torneos; reglas de elegibilidad y ascensos dentro de cada escala.
- [x] Cupo de la categoría opcional (vacío = sin límite; el sorteo arma los grupos con las inscritas).
- [x] Rebajas en inscripciones (monto y motivo) en la planilla de Pagos, con filtro «Con rebaja» y columnas en el Excel.
- [x] Reservas: anotar al encargado como invitado desde el buscador (no se guarda como jugador).
- [x] Eliminar jugador desde su ficha (reservas y pagos quedan a su nombre como invitado; no si es personal, jugó torneos o tiene sanciones).
- [x] Reserva sin tarifa: «Sin valor» en vez de «Pagada», valor editable en la reserva y campo directo al crearla.
- [x] Reservas: consumos (productos del club), «Cobrar todo» y «Anular» pago.
- [x] Consumos por jugador en la reserva («Cobrar todo» a cada uno) y consumos anotados a jugadores en torneos (Pagos del torneo).
- [x] Tarifas típicas: crear AM, PM y fin de semana de una vez.
- [x] Productos: «Retiro del equipo» (descuenta stock sin cobrar, a nombre de quien lo sacó) y resumen por persona de 30 días.
- [x] Venta de mesón con carrito (varios productos, un solo cobro) y venta a cualquier persona sin ficha («Vender a «X»»).
- [x] Interclub como tipo de evento: nómina por categoría, pagos y consumos, sin cuadro ni programación; filtro «Interclub» en Torneos.
- [x] Participación del año por jugador (torneos, americanos, interclubes) con descarga CSV, para premiar a los que más juegan.
- [x] Compartir evento por WhatsApp con mensajes de inscripción, «se está jugando» y resultados (editable).
- [x] Ranking: puntos dobles/triples por torneo, texto del club en la página del ranking y el jugador ve por defecto su categoría.
- [x] Interclub por equipos: 2 o más clubes, local/visita, partidos y llaves cargados a mano por categoría (otros clubes sólo con nombres), resultados y tabla por equipo en la ficha y en la página pública.
- [x] Interclub: parejas numeradas por equipo y categoría (las del club desde la nómina), partidos por pareja configurables (2 por defecto) con contador, cruces eligiendo parejas; sin «todos contra todos» en el interclub.
- [x] Interclub: «Pegar fixture» (hora | cancha | categoría | pareja | pareja rival; crea categorías y parejas), vincular parejas con la nómina y grilla por horario y cancha en la ficha y la página pública.
- [x] Interclub: sin inscripción en línea (sólo a mano), valor por persona en la categoría y lápiz para escribir nombres de parejas rivales.
- [x] Inscripciones: cobro por persona (quién paga, mitad a cada uno con «Los dos») y estado de pago por jugador en la nómina.
- [x] Deudores: página en el menú con todo lo pendiente por persona (parte de cada jugador en reservas, mitad de cada uno en inscripciones también preinscritas, consumos e invitados), botón Cobrar que abre la reserva o el torneo, y recordatorio por WhatsApp.
- [x] Canchas: duraciones con selección clara (sí/no), aviso si no calzan con la duración de las tarifas y nota de precio en proporción al reservar.
- [x] Página pública del torneo: premios completos en una ventana, botón «Inscríbete aquí» arriba y aviso de borrador (también en el panel, con las categorías sin costo).
- [x] Reglas de inscripción por torneo, configurables: solo jugadores registrados (los dos con cuenta), restricciones horarias solo AM/PM (o cualquier horario) y bloqueo de restricciones desde un día y hora.
- [x] Categorías cruzadas: Damas A = 4ª, B = 5ª, C y D = 6ª al jugar en varones (ajuste del club); un varón no puede inscribirse en damas.
- [x] «Inscritos» del torneo se puede tocar: tabla por categoría con contacto, estado y pago, y planilla descargable.
- [x] Teléfono y correo obligatorios para crear la cuenta, reservar en línea e inscribirse (ajuste del club «Teléfono obligatorio»).
- [x] Correos de reserva sin el valor (ajuste del club) y aviso de cancelación al eliminar una reserva.
- [x] Mixtos: el club marca qué categorías de hombres y de mujeres pueden jugar cada uno.
- [x] Reserva que pasó la hora sin que nadie llegara (y sin pagos): se puede cancelar sin multa y deja de figurar como deuda.
- [x] Productos que se venden por partes de otro (p. ej. «1/4 de tarro» descuenta del stock de tarros: cada 4 cuartos, un tarro).
- [x] Grilla de reservas: botón para ocultar los montos (facturado, cobrado, por cobrar y «Debe $…»); se recuerda en ese computador.
- [x] Deudores en pestañas: «Reservas y consumos» (por defecto), «Torneos» y «Todo».
- [x] Llave final rediseñada estilo transmisión: panel oscuro, líneas curvas que salen de la pareja ganadora e iluminan su camino, final destacada y tarjeta dorada de campeones (sitio, panel y TV).
- [x] Corregir el método de un pago (p. ej. efectivo → débito) sin anularlo, desde la lista de pagos de la reserva; no se permite si su caja ya se cerró.
- [x] Comando `padelea:torneo-prueba {club}`: torneo oculto con parejas inventadas (sin correo) y restricciones al azar; `--borrar=slug` lo elimina con sus jugadores.
- [x] «Sortear todas» en el encabezado del torneo: sortea de una vez las categorías sin cuadro y avisa cuáles se saltó y por qué.
- [x] En la fila de cada jugador de la reserva, botón «Sus pagos» para corregir el método o anular cada pago (los pagos sin jugador van al titular).
- [x] Programación con «Fase de grupos hasta» (tope) y botón «Simular» que muestra, sin guardar, cuántos partidos caben y hasta cuándo queda cada día.
- [x] Tarjeta «Programación» en el torneo: partidos por día, si los grupos terminan antes del tope, sin horario, y planilla para Excel (CSV).
- [x] Cuadro de cada categoría: restricciones por grupo, partidos sin horario posible (o con 1–2) y «Cambiar parejas de grupo».
- [x] Selector de productos con búsqueda en el mismo cuadro (consumos de torneo, consumos de la reserva y «sale del stock de»): muestra cuánto queda y la cantidad no pasa del stock. «Anotar consumo» ya no se desborda con nombres largos.
- [x] Jornada de caja con cierre de madrugada (ajuste «Cierre de la jornada», 4:00 por defecto; 0 = medianoche): lo cobrado o vendido antes cuenta para el día anterior en Caja, Finanzas, Reportes y al abrir la caja.
- [x] Venta de mesón con «Fecha de la venta»: hasta 7 días atrás, por si no se alcanzó a registrar en su jornada (queda en el registro de auditoría).
- [x] Caja: cada medio de pago abre el detalle de sus cobros del día (con cambio de medio en cada uno) y «Resumen del día» por medio y concepto.
- [x] Caja: el detalle por medio de pago muestra quién pagó (jugador, cliente de la venta o pareja inscrita), destacado en otro color (23/12)
- [x] Torneos: súper tie-break configurable por categoría (7, 10, 11 o 15 puntos; 11 por defecto), en el asistente, la ficha de la categoría y los textos (23/12)
- [x] Gastos: «Gastos del día» en Caja abre el detalle, con enlace a los del mes; Finanzas muestra «Gastos mes a mes» por categoría (6 meses) y cada monto o categoría abre su lista de gastos (30/12)
- [x] Reserva cancelada fuera de plazo: botón «Quitar multa» (permiso de descuentos, queda en auditoría) (30/12)
- [x] Finanzas: «Resumen financiero» entre dos fechas (entró, salió, queda, rentabilidad, acumulado por día o mes, por medio de pago y cada movimiento; cada monto general abre su detalle), con CSV e impresión/PDF (31/12)
- [x] Resumen financiero: aviso de que faltan gastos por registrar, nombrando los habituales sin nada en esas fechas (31/12)
- [x] Nombres de personas siempre en mayúsculas al guardar (cuentas, reservas, cupos, ventas, parejas) y los ya registrados corregidos con una migración (31/12)
- [x] Jugadores inventados del torneo de prueba marcados «FICTICIO: …» donde aparezcan, y al final en las búsquedas (31/12)
- [x] Foto de perfil para todos (jugadores y personal): se achica en el dispositivo antes de subirla, aviso «Agrega tu foto de perfil» en Mi cuenta y en el Inicio del panel, acceso en los menús y foto visible en el panel (31/12)
