import { EmptyState } from '@/components/padel/empty-state';
import { BlockCard, BlockDialog, SeriesDialog } from '@/components/reservations/schedule-dialogs';
import { NewReservationDialog, type SlotPick } from '@/components/reservations/new-reservation-dialog';
import { ReservationSheet } from '@/components/reservations/reservation-sheet';
import { Button } from '@/components/ui/button';
import AdminLayout from '@/layouts/admin-layout';
import { addDaysIso, clp, fromMinutes, todayIso, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Court, CourtBlockData, Option, Reservation } from '@/types';
import { Link, router } from '@inertiajs/react';
import { CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, GraduationCap, List, Lock, Plus, Repeat, UserX, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

interface Props {
    date: string;
    date_label: string;
    is_today: boolean;
    open: string | null;
    close: string | null;
    slot_minutes: number;
    courts: Court[];
    reservations: Reservation[];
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
    if (s === 'no_show') return { bar: 'bg-rose-500', card: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-100' };
    if (s === 'played' && r.balance <= 0) return { bar: 'bg-slate-300 dark:bg-slate-600', card: 'border-border bg-muted/80 text-muted-foreground' };
    const bar = r.balance > 0 ? 'bg-[repeating-linear-gradient(180deg,#f59e0b_0_6px,#fbbf24_6px_12px)]' : null;
    switch (r.type.value) {
        case 'class':
            return { bar: bar ?? 'bg-violet-500', card: 'border-violet-300/70 bg-violet-50 text-violet-950 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-50' };
        case 'fixed':
            return { bar: bar ?? 'bg-sky-500', card: 'border-sky-300/70 bg-sky-50 text-sky-950 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-50' };
        case 'tournament':
            return { bar: bar ?? 'bg-ball', card: 'border-court bg-court text-white' };
        default:
            return { bar: bar ?? 'bg-primary', card: 'border-primary/25 bg-primary/[0.07] text-foreground dark:bg-primary/20' };
    }
}

export default function ReservationsGrid(props: Props) {
    const { date, date_label, is_today, open, close, slot_minutes, courts, reservations, blocks, coaches, summary, methods } = props;
    const now = useNowMinutes(is_today);
    const scroller = useRef<HTMLDivElement>(null);
    const [pick, setPick] = useState<SlotPick>(null);
    const [selected, setSelected] = useState<number | null>(null);
    const [blockOpen, setBlockOpen] = useState(false);
    const [seriesOpen, setSeriesOpen] = useState(false);

    const slot = slot_minutes > 0 ? slot_minutes : 30;
    const openMin = open ? toMinutes(open) : 0;
    let closeMin = close ? toMinutes(close) : 0;
    if (open && closeMin <= openMin) closeMin += 1440;
    const height = (closeMin - openMin) * PX;
    const norm = (m: number) => (m < openMin && closeMin > 1440 ? m + 1440 : m);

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
        setSelected(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [date]);

    const go = (fecha: string) => router.get(route('admin.reservations.grid'), { fecha }, { preserveState: true, preserveScroll: true, replace: true });
    const pending = Math.max(summary.billed - summary.paid, 0);
    const isPastDay = date < todayIso();

    return (
        <AdminLayout title="Reservas" wide>
            {/* Encabezado */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0">
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wider text-primary uppercase">
                        Grilla de reservas
                        {is_today && <span className="rounded-full bg-ball px-2 py-0.5 text-[10px] text-ball-foreground">Hoy</span>}
                    </div>
                    <h1 className="truncate font-display text-2xl font-bold sm:text-3xl">{date_label}</h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-xl border bg-card p-1 shadow-xs">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => go(addDaysIso(date, -1))} aria-label="Día anterior">
                            <ChevronLeft />
                        </Button>
                        <Button variant={is_today ? 'secondary' : 'ghost'} size="sm" className="h-8 px-3 font-semibold" onClick={() => go(todayIso())}>
                            Hoy
                        </Button>
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => go(addDaysIso(date, 1))} aria-label="Día siguiente">
                            <ChevronRight />
                        </Button>
                        <input
                            type="date"
                            value={date}
                            onChange={(e) => e.target.value && go(e.target.value)}
                            className="tabular ml-1 h-8 rounded-lg border-0 bg-muted/60 px-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                            aria-label="Elegir fecha"
                        />
                    </div>
                </div>
            </div>

            {/* Resumen + acciones */}
            <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
                    <Chip label="Reservas" value={String(summary.count)} />
                    <Chip label="Facturado" value={clp(summary.billed)} />
                    <Chip label="Cobrado" value={clp(summary.paid)} accent="success" />
                    {pending > 0 && <Chip label="Por cobrar" value={clp(pending)} accent="warning" />}
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" size="sm" asChild>
                        <Link href={route('admin.reservations.index')}>
                            <List /> Lista
                        </Link>
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setSeriesOpen(true)} disabled={!open}>
                        <Repeat /> Turno fijo
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setBlockOpen(true)} disabled={!courts.length}>
                        <Lock /> Bloquear cancha
                    </Button>
                    <Button size="sm" onClick={() => courts[0] && times.length && setPick({ courtId: courts[0].id, time: nextFreeTime(times, is_today ? now : -1) })} disabled={!open || !courts.length}>
                        <CalendarPlus /> Nueva reserva
                    </Button>
                </div>
            </div>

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
                    <div ref={scroller} className="relative max-h-[calc(100dvh-14rem)] min-h-[420px] overflow-auto rounded-2xl border bg-card shadow-xs md:max-h-[calc(100dvh-15.5rem)]">
                        <div className="grid min-w-full" style={{ gridTemplateColumns: `3.5rem repeat(${courts.length}, minmax(9.5rem, 1fr))`, width: 'max-content', minWidth: '100%' }}>
                            {/* Esquina */}
                            <div className="sticky top-0 left-0 z-40 border-r border-b bg-card" />
                            {/* Cabeceras de cancha */}
                            {courts.map((c) => {
                                const list = byCourt.get(c.id) ?? [];
                                const mins = list.reduce((s, r) => s + r.minutes, 0);
                                const occ = Math.round((mins / Math.max(closeMin - openMin, 1)) * 100);
                                return (
                                    <div key={c.id} className="sticky top-0 z-30 border-b border-l bg-card/95 px-3 py-2.5 backdrop-blur">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate font-display text-sm font-bold">{c.name}</span>
                                            <span className="tabular shrink-0 text-[11px] font-semibold text-muted-foreground">{occ}%</span>
                                        </div>
                                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                                            <div className="h-full rounded-full bg-ball" style={{ width: `${Math.min(occ, 100)}%` }} />
                                        </div>
                                        <div className="mt-1 truncate text-[11px] text-muted-foreground">
                                            {list.length} {list.length === 1 ? 'reserva' : 'reservas'} · {c.indoor ? 'Techada' : 'Exterior'}
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Columna de horas */}
                            <div className="sticky left-0 z-20 border-r bg-card" style={{ height }}>
                                {slots.map((t) => (
                                    <div
                                        key={t}
                                        className={cn('tabular absolute right-1.5 left-0 pt-0.5 text-right', t % 60 === 0 ? 'text-xs font-semibold text-foreground' : 'text-[10px] text-muted-foreground/70')}
                                        style={{ top: (t - openMin) * PX }}
                                    >
                                        {fromMinutes(t % 1440)}
                                    </div>
                                ))}
                                {nowTop !== null && (
                                    <div className="absolute right-0 z-10 -translate-y-1/2 rounded-l-md bg-rose-500 px-1 text-[10px] font-bold text-white tabular" style={{ top: nowTop }}>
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
                                        return (
                                            <button
                                                key={t}
                                                type="button"
                                                onClick={() => setPick({ courtId: c.id, time: fromMinutes(t % 1440) })}
                                                className={cn(
                                                    'group absolute inset-x-0 flex items-start justify-center border-b pt-1 text-[11px] font-semibold text-primary/0 transition-colors hover:bg-primary/[0.06] hover:text-primary focus-visible:bg-primary/10 focus-visible:outline-none',
                                                    end % 60 === 0 ? 'border-border' : 'border-dashed border-border/50',
                                                    past && 'bg-muted/40',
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
                                            const s = b.starts_at.slice(0, 10) < date ? openMin : norm(toMinutes(b.start));
                                            const e = b.ends_at.slice(0, 10) > date ? closeMin : norm(toMinutes(b.end)) || closeMin;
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
                                        const s = norm(toMinutes(r.start));
                                        const e = s + r.minutes;
                                        const top = Math.max(s, openMin);
                                        const h = (Math.min(e, closeMin) - top) * PX;
                                        if (h <= 0) return null;
                                        const live = is_today && norm(now) >= s && norm(now) < e;
                                        return <ReservationCard key={r.id} r={r} top={(top - openMin) * PX} height={h} live={live} active={selected === r.id} onClick={() => setSelected(r.id)} />;
                                    })}

                                    {nowTop !== null && <div className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-rose-500 shadow-[0_0_0_2px_rgb(244_63_94/0.15)]" style={{ top: nowTop }} />}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {open && courts.length > 0 && <Legend />}

            <NewReservationDialog pick={pick} onClose={() => setPick(null)} date={date} courts={courts} coaches={coaches} methods={methods} times={times} />
            <ReservationSheet id={selected} onClose={() => setSelected(null)} courts={courts} methods={methods} times={times} version={reservations} />
            <BlockDialog open={blockOpen} onOpenChange={setBlockOpen} courts={courts} date={date} from={open ?? '08:00'} to={fromMinutes(Math.min(closeMin, 1439) % 1440 || 1439)} />
            <SeriesDialog open={seriesOpen} onOpenChange={setSeriesOpen} courts={courts} date={date} times={times} />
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
                'flex shrink-0 items-baseline gap-2 rounded-xl border bg-card px-3 py-2 shadow-xs',
                accent === 'warning' && 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10',
            )}
        >
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
            <span className={cn('tabular font-display text-base font-bold', accent === 'success' && 'text-emerald-600', accent === 'warning' && 'text-amber-700 dark:text-amber-300')}>{value}</span>
        </div>
    );
}

function ReservationCard({ r, top, height, live, active, onClick }: { r: Reservation; top: number; height: number; live: boolean; active: boolean; onClick: () => void }) {
    const t = tone(r);
    const roomy = height >= 76;
    const tight = height < 44;
    return (
        <button
            type="button"
            onClick={onClick}
            style={{ top: top + 2, height: height - 4 }}
            className={cn(
                'absolute inset-x-1 z-10 flex overflow-hidden rounded-lg border text-left shadow-xs transition hover:z-20 hover:-translate-y-px hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                t.card,
                active && 'z-20 ring-2 ring-primary',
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
                        <span className="tabular inline-flex rounded-md bg-amber-400 px-1.5 py-px text-[10px] font-bold text-amber-950">Debe {clp(r.balance)}</span>
                    </span>
                )}
                {roomy && r.balance <= 0 && r.paid > 0 && r.status.value !== 'no_show' && <span className="mt-auto text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">Pagada</span>}
            </span>
        </button>
    );
}

function Legend() {
    const items: [string, string][] = [
        ['bg-primary', 'Arriendo'],
        ['bg-violet-500', 'Clase'],
        ['bg-sky-500', 'Turno fijo'],
        ['bg-amber-400', 'Con saldo'],
        ['bg-slate-300', 'Jugada'],
        ['bg-rose-500', 'No se presentó'],
    ];
    return (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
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
            <span className="ml-auto hidden sm:inline">Toca un espacio libre para reservar.</span>
        </div>
    );
}
