import { EmptyState } from '@/components/padel/empty-state';
import { NewReservationDialog, type SlotPick } from '@/components/reservations/new-reservation-dialog';
import { ReservationSheet } from '@/components/reservations/reservation-sheet';
import { BlockCard, BlockDialog, SeriesDialog } from '@/components/reservations/schedule-dialogs';
import { Button } from '@/components/ui/button';
import AdminLayout, { useCan } from '@/layouts/admin-layout';
import { addDaysIso, clp, fromMinutes, todayIso, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Court, CourtBlockData, Option, Reservation } from '@/types';
import { Link, router, usePage } from '@inertiajs/react';
import {
    CalendarOff,
    CalendarPlus,
    ChevronLeft,
    ChevronRight,
    Clock,
    Eye,
    EyeOff,
    GraduationCap,
    List,
    Lock,
    Plus,
    Repeat,
    Users,
    UserX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

interface Props {
    date: string;
    date_label: string;
    is_today: boolean;
    open: string | null;
    close: string | null;
    slot_minutes: number;
    /** `off`: cancha inactiva o en mantención que igual tiene reservas este día. */
    courts: (Court & { off?: boolean })[];
    /** `off_hours`: reserva fuera del horario de atención del día. */
    reservations: (Reservation & { off_hours?: boolean })[];
    blocks: CourtBlockData[];
    coaches: { id: number; name: string }[];
    summary: { count: number; billed: number; paid: number };
    methods: Option[];
}

/** Píxeles por minuto: 90 minutos ≈ 96 px, suficiente para tres líneas. */
const PX = 64 / 60;

function useNowMinutes(active: boolean) {
    const calc = () => {
        const d = new Date();
        return d.getHours() * 60 + d.getMinutes();
    };
    const [now, setNow] = useState(calc);
    useEffect(() => {
        if (!active) return;
        const t = window.setInterval(() => setNow(calc()), 30_000);
        return () => window.clearInterval(t);
    }, [active]);
    return now;
}

function tone(r: Reservation) {
    const s = r.status.value;
    if (s === 'no_show')
        return {
            bar: 'bg-rose-500',
            card: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-100',
        };
    if (s === 'played' && r.balance <= 0) return { bar: 'bg-slate-300 dark:bg-slate-600', card: 'border-border bg-muted/80 text-muted-foreground' };
    const bar = r.balance > 0 ? 'bg-[repeating-linear-gradient(180deg,#f59e0b_0_6px,#fbbf24_6px_12px)]' : null;
    switch (r.type.value) {
        case 'class':
            return {
                bar: bar ?? 'bg-violet-500',
                card: 'border-violet-300/70 bg-violet-50 text-violet-950 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-50',
            };
        case 'fixed':
            return {
                bar: bar ?? 'bg-sky-500',
                card: 'border-sky-300/70 bg-sky-50 text-sky-950 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-50',
            };
        case 'tournament':
            return { bar: bar ?? 'bg-ball', card: 'border-court bg-court text-white' };
        default:
            return { bar: bar ?? 'bg-primary', card: 'border-primary/25 bg-primary/[0.07] text-foreground dark:bg-primary/20' };
    }
}

export default function ReservationsGrid(props: Props) {
    const { date, date_label, is_today, open, close, slot_minutes, courts, reservations, blocks, coaches, summary, methods } = props;
    const now = useNowMinutes(is_today);
    const can = useCan();
    const canManage = can('reservations.manage');
    const activeCourts = useMemo(() => courts.filter((c) => !c.off), [courts]);
    const scroller = useRef<HTMLDivElement>(null);
    const [pick, setPick] = useState<SlotPick>(null);
    // ?reserva=ID abre esa reserva (p. ej. desde «Deudores»).
    const { url } = usePage();
    const firstDay = useRef(true);
    const [selected, setSelected] = useState<number | null>(() => {
        const id = Number(new URLSearchParams(url.split('?')[1] ?? '').get('reserva'));
        return id > 0 ? id : null;
    });
    // Ocultar montos: para que no se vean en el computador del mesón. Se recuerda en este navegador.
    const [hideAmounts, setHideAmounts] = useState(() => typeof window !== 'undefined' && localStorage.getItem('grid.hideAmounts') === '1');
    const toggleAmounts = () =>
        setHideAmounts((v) => {
            localStorage.setItem('grid.hideAmounts', v ? '0' : '1');
            return !v;
        });
    const money = (n: number) => (hideAmounts ? '$ •••' : clp(n));
    const [blockOpen, setBlockOpen] = useState(false);
    const [seriesOpen, setSeriesOpen] = useState(false);

    const slot = slot_minutes > 0 ? slot_minutes : 30;
    const openMin = open ? toMinutes(open) : 0;
    let closeMin = close ? toMinutes(close) : 0;
    if (open && closeMin <= openMin) closeMin += 1440;
    const height = (closeMin - openMin) * PX;
    const norm = (m: number) => (m < openMin && closeMin > 1440 ? m + 1440 : m);
    // Minutos desde la medianoche de `date` (el día siguiente suma 1440), para ubicar reservas y bloqueos.
    const nextDay = addDaysIso(date, 1);
    const at = (d: string, hhmm: string) => (d < date ? -1 : d === date ? toMinutes(hhmm) : d === nextDay ? toMinutes(hhmm) + 1440 : 2 * 1440 + 1);
    const offHours = reservations.filter((r) => r.off_hours || courts.find((c) => c.id === r.court_id)?.off);

    const slots = useMemo(() => {
        const out: number[] = [];
        for (let t = openMin; t < closeMin; t += slot) out.push(t);
        return out;
    }, [openMin, closeMin, slot]);
    const times = useMemo(() => slots.filter((t) => t + 30 <= closeMin).map((t) => fromMinutes(t % 1440)), [slots, closeMin]);

    const byCourt = useMemo(() => {
        const map = new Map<number, Reservation[]>();
        reservations.forEach((r) => map.set(r.court_id, [...(map.get(r.court_id) ?? []), r]));
        return map;
    }, [reservations]);

    const nowTop = is_today && open && norm(now) >= openMin && norm(now) <= closeMin ? (norm(now) - openMin) * PX : null;

    // Lleva la grilla a la hora actual (o al inicio) al cambiar de día.
    useEffect(() => {
        const el = scroller.current;
        if (!el) return;
        el.scrollTop = nowTop !== null ? Math.max(nowTop - 120, 0) : 0;
        // Al entrar con ?reserva=ID no se cierra la reserva pedida.
        if (firstDay.current) firstDay.current = false;
        else setSelected(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [date]);

    const go = (fecha: string) =>
        router.get(route('admin.reservations.grid'), { fecha }, { preserveState: true, preserveScroll: true, replace: true });
    const pending = Math.max(summary.billed - summary.paid, 0);
    const isPastDay = date < todayIso();

    return (
        <AdminLayout title="Reservas" wide>
            {/* Encabezado */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0">
                    <div className="text-primary mb-1 flex items-center gap-2 text-xs font-semibold tracking-wider uppercase">
                        Grilla de reservas
                        {is_today && <span className="bg-ball text-ball-foreground rounded-full px-2 py-0.5 text-[10px]">Hoy</span>}
                    </div>
                    <h1 className="font-display truncate text-2xl font-bold sm:text-3xl">{date_label}</h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="bg-card flex items-center rounded-xl border p-1 shadow-xs">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => go(addDaysIso(date, -1))} aria-label="Día anterior">
                            <ChevronLeft />
                        </Button>
                        <Button
                            variant={is_today ? 'secondary' : 'ghost'}
                            size="sm"
                            className="h-8 px-3 font-semibold"
                            onClick={() => go(todayIso())}
                        >
                            Hoy
                        </Button>
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => go(addDaysIso(date, 1))} aria-label="Día siguiente">
                            <ChevronRight />
                        </Button>
                        <input
                            type="date"
                            value={date}
                            onChange={(e) => e.target.value && go(e.target.value)}
                            className="tabular bg-muted/60 focus-visible:ring-ring ml-1 h-8 rounded-lg border-0 px-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
                            aria-label="Elegir fecha"
                        />
                    </div>
                </div>
            </div>

            {/* Resumen + acciones */}
            <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
                    <Chip label="Reservas" value={String(summary.count)} />
                    <Chip label="Facturado" value={money(summary.billed)} />
                    <Chip label="Cobrado" value={money(summary.paid)} accent="success" />
                    {pending > 0 && <Chip label="Por cobrar" value={money(pending)} accent="warning" />}
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0 self-center"
                        onClick={toggleAmounts}
                        aria-label={hideAmounts ? 'Mostrar montos' : 'Ocultar montos'}
                        title={hideAmounts ? 'Mostrar montos' : 'Ocultar montos (para que no se vean en pantalla)'}
                    >
                        {hideAmounts ? <Eye /> : <EyeOff />}
                    </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" size="sm" asChild>
                        <Link href={route('admin.reservations.index')}>
                            <List /> Lista
                        </Link>
                    </Button>
                    {canManage && (
                        <>
                            <Button variant="outline" size="sm" onClick={() => setSeriesOpen(true)} disabled={!open}>
                                <Repeat /> Turno fijo
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setBlockOpen(true)} disabled={!activeCourts.length}>
                                <Lock /> Bloquear cancha
                            </Button>
                            <Button
                                size="sm"
                                onClick={() =>
                                    activeCourts[0] &&
                                    times.length &&
                                    setPick({ courtId: activeCourts[0].id, time: nextFreeTime(times, is_today ? now : -1) })
                                }
                                disabled={!open || !activeCourts.length}
                            >
                                <CalendarPlus /> Nueva reserva
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {/* Reservas que no calzan con el horario o están en canchas fuera de servicio */}
            {offHours.length > 0 && (
                <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <Clock className="size-4" />
                        {offHours.length === 1 ? '1 reserva fuera de horario' : `${offHours.length} reservas fuera de horario`} o en canchas fuera de
                        servicio
                    </div>
                    <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-300/80">
                        Cambió el horario del club o la cancha no está activa. Revísalas: muévelas o cancélalas.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {offHours.map((r) => (
                            <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelected(r.id)}
                                className="tabular bg-background hover:bg-accent rounded-lg border border-amber-300 px-2 py-1 text-xs font-medium dark:border-amber-500/40"
                            >
                                {r.start}–{r.end} · {r.court} · {r.holder}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Grilla */}
            <div className="mt-4">
                {!open ? (
                    <EmptyState
                        icon={CalendarOff}
                        title="El club está cerrado este día"
                        description="No hay horario de atención para esta fecha. Revisa los horarios o días especiales del club."
                        action={
                            <Button variant="outline" onClick={() => go(addDaysIso(date, 1))}>
                                Ver el día siguiente <ChevronRight />
                            </Button>
                        }
                    />
                ) : courts.length === 0 ? (
                    <EmptyState icon={CalendarOff} title="No hay canchas activas" description="Agrega o activa canchas en «Canchas y tarifas»." />
                ) : (
                    <div
                        ref={scroller}
                        className="bg-card relative max-h-[calc(100dvh-14rem)] min-h-[420px] overflow-auto rounded-2xl border shadow-xs md:max-h-[calc(100dvh-15.5rem)]"
                    >
                        <div
                            className="grid min-w-full"
                            style={{
                                gridTemplateColumns: `3.5rem repeat(${courts.length}, minmax(9.5rem, 1fr))`,
                                width: 'max-content',
                                minWidth: '100%',
                            }}
                        >
                            {/* Esquina */}
                            <div className="bg-card sticky top-0 left-0 z-40 border-r border-b" />
                            {/* Cabeceras de cancha */}
                            {courts.map((c) => {
                                const list = byCourt.get(c.id) ?? [];
                                const mins = list.reduce((s, r) => s + r.minutes, 0);
                                const occ = Math.round((mins / Math.max(closeMin - openMin, 1)) * 100);
                                return (
                                    <div
                                        key={c.id}
                                        className={cn(
                                            'bg-card/95 sticky top-0 z-30 border-b border-l px-3 py-2.5 backdrop-blur',
                                            c.off && 'bg-muted/95',
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-display truncate text-sm font-bold">
                                                {c.name}
                                                {c.off && (
                                                    <span className="ml-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                                        ({c.status.label})
                                                    </span>
                                                )}
                                            </span>
                                            <span className="tabular text-muted-foreground shrink-0 text-[11px] font-semibold">{occ}%</span>
                                        </div>
                                        <div className="bg-muted mt-1 h-1 overflow-hidden rounded-full">
                                            <div className="bg-ball h-full rounded-full" style={{ width: `${Math.min(occ, 100)}%` }} />
                                        </div>
                                        <div className="text-muted-foreground mt-1 truncate text-[11px]">
                                            {list.length} {list.length === 1 ? 'reserva' : 'reservas'} · {c.indoor ? 'Techada' : 'Exterior'}
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Columna de horas */}
                            <div className="bg-card sticky left-0 z-20 border-r" style={{ height }}>
                                {slots.map((t) => (
                                    <div
                                        key={t}
                                        className={cn(
                                            'tabular absolute right-1.5 left-0 pt-0.5 text-right',
                                            t % 60 === 0 ? 'text-foreground text-xs font-semibold' : 'text-muted-foreground/70 text-[10px]',
                                        )}
                                        style={{ top: (t - openMin) * PX }}
                                    >
                                        {fromMinutes(t % 1440)}
                                    </div>
                                ))}
                                {nowTop !== null && (
                                    <div
                                        className="tabular absolute right-0 z-10 -translate-y-1/2 rounded-l-md bg-rose-500 px-1 text-[10px] font-bold text-white"
                                        style={{ top: nowTop }}
                                    >
                                        {fromMinutes(now)}
                                    </div>
                                )}
                            </div>

                            {/* Columnas de canchas */}
                            {courts.map((c) => (
                                <div key={c.id} className="relative border-l" style={{ height }}>
                                    {slots.map((t) => {
                                        const past = isPastDay || (is_today && t + slot <= norm(now));
                                        const end = t + slot;
                                        const bookable = canManage && !c.off;
                                        return (
                                            <button
                                                key={t}
                                                type="button"
                                                disabled={!bookable}
                                                onClick={() =>
                                                    setPick({ courtId: c.id, time: fromMinutes(t % 1440), date: t >= 1440 ? nextDay : date })
                                                }
                                                className={cn(
                                                    'group text-primary/0 hover:bg-primary/[0.06] hover:text-primary focus-visible:bg-primary/10 absolute inset-x-0 flex items-start justify-center border-b pt-1 text-[11px] font-semibold transition-colors focus-visible:outline-none',
                                                    end % 60 === 0 ? 'border-border' : 'border-border/50 border-dashed',
                                                    past && 'bg-muted/40',
                                                    !bookable && 'cursor-default hover:bg-transparent',
                                                    c.off && 'bg-[repeating-linear-gradient(135deg,var(--muted)_0_2px,transparent_2px_8px)]',
                                                )}
                                                style={{ top: (t - openMin) * PX, height: slot * PX }}
                                                aria-label={`Reservar ${c.name} a las ${fromMinutes(t % 1440)}`}
                                            >
                                                <span className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                                                    <Plus className="size-3" />
                                                    {fromMinutes(t % 1440)}
                                                </span>
                                            </button>
                                        );
                                    })}

                                    {blocks
                                        .filter((b) => b.court_id === c.id)
                                        .map((b) => {
                                            const s = at(b.starts_at.slice(0, 10), b.start);
                                            const e = at(b.ends_at.slice(0, 10), b.end);
                                            const top = Math.max(s, openMin);
                                            const bottom = Math.min(e, closeMin);
                                            if (bottom <= top) return null;
                                            return (
                                                <BlockCard
                                                    key={`b${b.id}`}
                                                    block={b}
                                                    label={`${fromMinutes(top % 1440)}–${fromMinutes(bottom % 1440)}`}
                                                    style={{ top: (top - openMin) * PX + 2, height: (bottom - top) * PX - 4 }}
                                                />
                                            );
                                        })}

                                    {(byCourt.get(c.id) ?? []).map((r) => {
                                        const s = at(r.date, r.start);
                                        const e = s + r.minutes;
                                        const top = Math.max(s, openMin);
                                        const h = (Math.min(e, closeMin) - top) * PX;
                                        if (h <= 0) return null;
                                        const live = is_today && norm(now) >= s && norm(now) < e;
                                        return (
                                            <ReservationCard
                                                key={r.id}
                                                r={r}
                                                top={(top - openMin) * PX}
                                                height={h}
                                                live={live}
                                                active={selected === r.id}
                                                hideAmounts={hideAmounts}
                                                onClick={() => setSelected(r.id)}
                                            />
                                        );
                                    })}

                                    {nowTop !== null && (
                                        <div
                                            className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-rose-500 shadow-[0_0_0_2px_rgb(244_63_94/0.15)]"
                                            style={{ top: nowTop }}
                                        />
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {open && courts.length > 0 && <Legend canManage={canManage} />}

            <NewReservationDialog
                pick={pick}
                onClose={() => setPick(null)}
                date={date}
                courts={activeCourts}
                coaches={coaches}
                methods={methods}
                times={times}
            />
            <ReservationSheet
                id={selected}
                onClose={() => setSelected(null)}
                courts={activeCourts}
                methods={methods}
                times={times}
                version={reservations}
            />
            <BlockDialog
                open={blockOpen}
                onOpenChange={setBlockOpen}
                courts={activeCourts}
                date={date}
                from={open ?? '08:00'}
                to={fromMinutes(Math.min(closeMin, 1439) % 1440 || 1439)}
            />
            <SeriesDialog open={seriesOpen} onOpenChange={setSeriesOpen} courts={activeCourts} date={date} times={times} />
        </AdminLayout>
    );
}

function nextFreeTime(times: string[], now: number) {
    if (now < 0) return times[0];
    return times.find((t) => toMinutes(t) >= now) ?? times[0];
}

function Chip({ label, value, accent }: { label: string; value: string; accent?: 'success' | 'warning' }) {
    return (
        <div
            className={cn(
                'bg-card flex shrink-0 items-baseline gap-2 rounded-xl border px-3 py-2 shadow-xs',
                accent === 'warning' && 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10',
            )}
        >
            <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">{label}</span>
            <span
                className={cn(
                    'tabular font-display text-base font-bold',
                    accent === 'success' && 'text-emerald-600',
                    accent === 'warning' && 'text-amber-700 dark:text-amber-300',
                )}
            >
                {value}
            </span>
        </div>
    );
}

function ReservationCard({
    r,
    top,
    height,
    live,
    active,
    hideAmounts,
    onClick,
}: {
    r: Reservation;
    top: number;
    height: number;
    live: boolean;
    active: boolean;
    hideAmounts: boolean;
    onClick: () => void;
}) {
    const t = tone(r);
    const roomy = height >= 76;
    const tight = height < 44;
    return (
        <button
            type="button"
            onClick={onClick}
            style={{ top: top + 2, height: height - 4 }}
            className={cn(
                'focus-visible:ring-ring absolute inset-x-1 z-10 flex overflow-hidden rounded-lg border text-left shadow-xs transition hover:z-20 hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:outline-none',
                t.card,
                active && 'ring-primary z-20 ring-2',
                live && 'ring-2 ring-rose-400/70',
            )}
        >
            <span className={cn('w-1 shrink-0', t.bar)} />
            <span className={cn('flex min-w-0 flex-1 flex-col px-2', tight ? 'justify-center py-0.5' : 'py-1.5')}>
                <span className="flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-[13px] leading-tight font-semibold">{r.holder}</span>
                    {r.capacity && r.missing !== null && !['cancelled', 'late_cancelled'].includes(r.status.value) && (
                        <span
                            title={r.missing > 0 ? `${r.missing === 1 ? 'Falta 1 jugador' : `Faltan ${r.missing} jugadores`}` : 'Cancha completa'}
                            className={cn(
                                'tabular inline-flex shrink-0 items-center gap-0.5 rounded px-1 text-[10px] leading-4 font-bold',
                                r.missing > 0 ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'bg-black/5 opacity-70 dark:bg-white/10',
                            )}
                        >
                            <Users className="size-2.5" />
                            {r.capacity - r.missing}/{r.capacity}
                        </span>
                    )}
                    {r.status.value === 'no_show' && <UserX className="size-3.5 shrink-0" />}
                    {live && <span className="live-dot relative inline-block size-2 shrink-0 rounded-full bg-rose-500" title="En juego" />}
                </span>
                {!tight && (
                    <span className="tabular mt-0.5 truncate text-[11px] opacity-75">
                        {r.start}–{r.end}
                        {r.type.value !== 'normal' && !r.coach && ` · ${r.type.label}`}
                    </span>
                )}
                {!tight && r.coach && (
                    <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium opacity-90">
                        <GraduationCap className="size-3 shrink-0" />
                        {r.coach.short}
                    </span>
                )}
                {roomy && r.status.value === 'no_show' && <span className="mt-auto text-[11px] font-semibold">No se presentó</span>}
                {!tight && r.balance > 0 && r.status.value !== 'no_show' && (
                    <span className="mt-auto pt-0.5">
                        <span className="tabular inline-flex rounded-md bg-amber-400 px-1.5 py-px text-[10px] font-bold text-amber-950">
                            {hideAmounts ? 'Debe' : `Debe ${clp(r.balance)}`}
                        </span>
                    </span>
                )}
                {roomy && r.balance <= 0 && r.paid > 0 && r.status.value !== 'no_show' && (
                    <span className="mt-auto text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">Pagada</span>
                )}
            </span>
        </button>
    );
}

function Legend({ canManage }: { canManage: boolean }) {
    const items: [string, string][] = [
        ['bg-primary', 'Arriendo'],
        ['bg-violet-500', 'Clase'],
        ['bg-sky-500', 'Turno fijo'],
        ['bg-amber-400', 'Con saldo'],
        ['bg-slate-300', 'Jugada'],
        ['bg-rose-500', 'No se presentó'],
    ];
    return (
        <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            {items.map(([c, l]) => (
                <span key={l} className="flex items-center gap-1.5">
                    <span className={cn('size-2.5 rounded-sm', c)} />
                    {l}
                </span>
            ))}
            <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm border border-slate-300 bg-[repeating-linear-gradient(135deg,var(--muted)_0_2px,transparent_2px_4px)]" />
                Bloqueo
            </span>
            {canManage && <span className="ml-auto hidden sm:inline">Toca un espacio libre para reservar.</span>}
        </div>
    );
}
