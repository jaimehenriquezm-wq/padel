import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { NativeSelect } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import AdminLayout, { useCan } from '@/layouts/admin-layout';
import { clp, dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Paginated, Reservation } from '@/types';
import { Link, router } from '@inertiajs/react';
import { CalendarDays, Download, GraduationCap, Search, SearchX, X } from 'lucide-react';
import { useEffect, useState } from 'react';

type Filters = { desde?: string; hasta?: string; estado?: string; cancha?: string; buscar?: string; con_saldo?: string | boolean; por_armar?: string | boolean };

interface Props {
    reservations: Paginated<Reservation>;
    filters: Filters;
    courts: { id: number; name: string }[];
    statuses: Option[];
}

const inputCls = 'h-10 rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

export default function ReservationsIndex({ reservations, filters, courts, statuses }: Props) {
    const can = useCan();
    const flag = (v?: string | boolean) => v === true || v === '1' || v === 'true';
    const [f, setF] = useState<Filters>({ ...filters, con_saldo: flag(filters.con_saldo), por_armar: flag(filters.por_armar) });
    const [q, setQ] = useState(filters.buscar ?? '');

    const apply = (next: Filters) => {
        const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false).map(([k, v]) => [k, v === true ? 1 : v]));
        router.get(route('admin.reservations.index'), clean, { preserveState: true, preserveScroll: true, replace: true });
    };
    const set = (k: keyof Filters, v: string | boolean) => {
        const next = { ...f, [k]: v };
        setF(next);
        apply(next);
    };

    // Búsqueda con pausa mientras se escribe.
    useEffect(() => {
        if (q === (f.buscar ?? '')) return;
        const t = window.setTimeout(() => {
            const next = { ...f, buscar: q };
            setF(next);
            apply(next);
        }, 300);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q]);

    const hasFilters = !!(f.desde || f.hasta || f.estado || f.cancha || f.buscar || f.con_saldo || f.por_armar);
    const pageBalance = reservations.data.reduce((s, r) => s + Math.max(r.balance, 0), 0);

    return (
        <AdminLayout title="Lista de reservas">
            <PageHeader
                eyebrow="Reservas"
                title="Lista de reservas"
                description={`${reservations.total} ${reservations.total === 1 ? 'reserva' : 'reservas'}${hasFilters ? ' con los filtros aplicados' : ''}.`}
                actions={
                    <>
                        {can('reports.view') && (
                            <Button variant="outline" asChild>
                                <a href={route('admin.reports.export', { desde: f.desde || undefined, hasta: f.hasta || undefined })}>
                                    <Download /> Exportar CSV
                                </a>
                            </Button>
                        )}
                        <Button asChild>
                            <Link href={route('admin.reservations.grid')}>
                                <CalendarDays /> Ver grilla
                            </Link>
                        </Button>
                    </>
                }
            />

            {/* Filtros */}
            <div className="mt-6 rounded-2xl border bg-card p-4 shadow-xs">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]">
                    <div className="relative sm:col-span-2 lg:col-span-1">
                        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o teléfono…" className={cn(inputCls, 'w-full pl-9')} />
                    </div>
                    <label className="grid gap-1">
                        <span className="sr-only">Desde</span>
                        <input type="date" value={f.desde ?? ''} onChange={(e) => set('desde', e.target.value)} className={inputCls} title="Desde" />
                    </label>
                    <label className="grid gap-1">
                        <span className="sr-only">Hasta</span>
                        <input type="date" value={f.hasta ?? ''} onChange={(e) => set('hasta', e.target.value)} className={inputCls} title="Hasta" />
                    </label>
                    <NativeSelect value={f.estado ?? ''} onChange={(e) => set('estado', e.target.value)}>
                        <option value="">Todos los estados</option>
                        {statuses.map((s) => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </NativeSelect>
                    <NativeSelect value={f.cancha ?? ''} onChange={(e) => set('cancha', e.target.value)}>
                        <option value="">Todas las canchas</option>
                        {courts.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </NativeSelect>
                    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm whitespace-nowrap">
                        <Switch checked={!!f.con_saldo} onCheckedChange={(v) => set('con_saldo', v)} className="scale-90" />
                        Con saldo
                    </label>
                    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm whitespace-nowrap" title="Próximos partidos con cupos libres">
                        <Switch checked={!!f.por_armar} onCheckedChange={(v) => set('por_armar', v)} className="scale-90" />
                        Faltan jugadores
                    </label>
                </div>
                {hasFilters && (
                    <button
                        type="button"
                        onClick={() => {
                            setF({});
                            setQ('');
                            router.get(route('admin.reservations.index'), {}, { preserveState: true, replace: true });
                        }}
                        className="mt-3 flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                        <X className="size-3.5" /> Limpiar filtros
                    </button>
                )}
            </div>

            {reservations.data.length === 0 ? (
                <EmptyState icon={SearchX} title="No hay reservas" description={hasFilters ? 'Prueba con otros filtros.' : 'Aún no hay reservas registradas.'} className="mt-6" />
            ) : (
                <>
                    {/* Tabla (escritorio) */}
                    <div className="mt-6 hidden overflow-hidden rounded-2xl border bg-card shadow-xs md:block">
                        <table className="tabular w-full text-sm">
                            <thead>
                                <tr className="border-b bg-muted/40 text-left text-[11px] tracking-wider text-muted-foreground uppercase">
                                    <th className="py-3 pl-5 font-semibold">Fecha</th>
                                    <th className="py-3 font-semibold">Cancha</th>
                                    <th className="py-3 font-semibold">Titular</th>
                                    <th className="py-3 font-semibold">Estado</th>
                                    <th className="py-3 text-right font-semibold">Total</th>
                                    <th className="py-3 text-right font-semibold">Pagado</th>
                                    <th className="py-3 pr-5 text-right font-semibold">Saldo</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {reservations.data.map((r) => {
                                    const cancelled = ['cancelled', 'late_cancelled'].includes(r.status.value);
                                    return (
                                        <tr
                                            key={r.id}
                                            onClick={() => router.get(route('admin.reservations.grid'), { fecha: r.date })}
                                            className={cn('cursor-pointer transition-colors hover:bg-muted/40', cancelled && 'text-muted-foreground')}
                                        >
                                            <td className="py-3 pl-5">
                                                <div className="font-semibold capitalize">{dateLabel(r.date)}</div>
                                                <div className="text-xs text-muted-foreground">
                                                    {r.start}–{r.end}
                                                </div>
                                            </td>
                                            <td className="py-3">
                                                <div className="font-medium">{r.court}</div>
                                                <div className="text-xs text-muted-foreground">{r.type.label}</div>
                                            </td>
                                            <td className="max-w-64 py-3">
                                                <div className={cn('flex items-center gap-1.5 truncate font-medium', cancelled && 'line-through')}>
                                                    <span className="truncate">{r.holder}</span>
                                                    {!cancelled && <PlayersChip r={r} />}
                                                </div>
                                                <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                                    {r.coach ? (
                                                        <>
                                                            <GraduationCap className="size-3" /> {r.coach.short}
                                                        </>
                                                    ) : (
                                                        r.holder_phone
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-3">
                                                <EnumBadge value={r.status} />
                                            </td>
                                            <td className="py-3 text-right">{clp(r.amount_due)}</td>
                                            <td className="py-3 text-right text-muted-foreground">{clp(r.paid)}</td>
                                            <td className="py-3 pr-5 text-right">
                                                {r.balance > 0 ? <span className="font-bold text-amber-600">{clp(r.balance)}</span> : <span className="text-emerald-600">—</span>}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            {pageBalance > 0 && (
                                <tfoot>
                                    <tr className="border-t bg-muted/30 text-sm">
                                        <td colSpan={6} className="py-3 pl-5 text-right text-muted-foreground">
                                            Saldo en esta página
                                        </td>
                                        <td className="py-3 pr-5 text-right font-bold text-amber-600">{clp(pageBalance)}</td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>

                    {/* Tarjetas (móvil) */}
                    <ul className="mt-6 space-y-2 md:hidden">
                        {reservations.data.map((r) => (
                            <li key={r.id}>
                                <Link href={route('admin.reservations.grid', { fecha: r.date })} className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-xs">
                                    <div className="tabular w-14 shrink-0 text-center">
                                        <div className="text-[11px] font-semibold text-muted-foreground capitalize">{dateLabel(r.date, { day: 'numeric', month: 'short' })}</div>
                                        <div className="font-display text-lg leading-tight font-bold">{r.start}</div>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 truncate font-semibold">
                                            <span className="truncate">{r.holder}</span>
                                            <PlayersChip r={r} />
                                        </div>
                                        <div className="truncate text-xs text-muted-foreground">
                                            {r.court} · {r.type.label}
                                        </div>
                                        <EnumBadge value={r.status} className="mt-1" />
                                    </div>
                                    <div className="tabular shrink-0 text-right">
                                        <div className="text-sm font-semibold">{clp(r.amount_due)}</div>
                                        {r.balance > 0 && <div className="text-xs font-bold text-amber-600">Debe {clp(r.balance)}</div>}
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>

                    {/* Paginación */}
                    {reservations.last_page > 1 && (
                        <div className="mt-6 flex flex-col items-center justify-between gap-3 sm:flex-row">
                            <p className="text-sm text-muted-foreground">
                                Mostrando {reservations.from}–{reservations.to} de {reservations.total}
                            </p>
                            <nav className="flex flex-wrap gap-1">
                                {reservations.links.map((l, i) => {
                                    const label = l.label.replace('&laquo;', '‹').replace('&raquo;', '›').replace(/Previous|Anterior/i, '').replace(/Next|Siguiente/i, '').trim() || (i === 0 ? '‹' : '›');
                                    return l.url ? (
                                        <Link
                                            key={i}
                                            href={l.url}
                                            preserveScroll
                                            preserveState
                                            className={cn(
                                                'tabular flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm font-medium transition',
                                                l.active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
                                            )}
                                        >
                                            {label}
                                        </Link>
                                    ) : (
                                        <span key={i} className="flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm text-muted-foreground/50">
                                            {label}
                                        </span>
                                    );
                                })}
                            </nav>
                        </div>
                    )}
                </>
            )}
        </AdminLayout>
    );
}

function PlayersChip({ r }: { r: Reservation }) {
    if (!r.capacity || r.missing === null) return null;
    return (
        <span
            className={cn(
                'tabular shrink-0 rounded-full px-1.5 text-[11px] font-semibold',
                r.missing > 0 ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300' : 'bg-muted text-muted-foreground',
            )}
            title={r.missing > 0 ? `Faltan ${r.missing}` : 'Cancha completa'}
        >
            {r.capacity - r.missing}/{r.capacity}
        </span>
    );
}
