import { Pagination } from '@/components/club-admin/common';
import { EmptyState } from '@/components/padel/empty-state';
import { PageHeader } from '@/components/padel/page-header';
import AdminLayout from '@/layouts/admin-layout';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';
import { router } from '@inertiajs/react';
import {
    Banknote,
    Building2,
    CalendarDays,
    ChevronDown,
    History,
    type LucideIcon,
    Medal,
    ShieldAlert,
    Trophy,
    UserRound,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';

interface Log {
    id: number;
    action: string;
    description: string | null;
    user: string | null;
    changes: Record<string, unknown> | unknown[] | null;
    created_at: string;
}

interface Props {
    logs: Paginated<Log>;
    filter: string | null;
}

const FILTERS: { value: string; label: string; icon: LucideIcon; tone: string }[] = [
    { value: 'reservation', label: 'Reservas', icon: CalendarDays, tone: 'bg-primary/10 text-primary' },
    { value: 'payment', label: 'Pagos', icon: Banknote, tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
    { value: 'cash', label: 'Caja', icon: Wallet, tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
    { value: 'sanction', label: 'Sanciones', icon: ShieldAlert, tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
    { value: 'draw', label: 'Cuadros', icon: Trophy, tone: 'bg-ball/25 text-lime-800 dark:text-ball' },
    { value: 'match', label: 'Partidos', icon: Trophy, tone: 'bg-ball/25 text-lime-800 dark:text-ball' },
    { value: 'registration', label: 'Inscripciones', icon: UserRound, tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
    { value: 'ranking', label: 'Ranking', icon: Medal, tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
    { value: 'club', label: 'Club', icon: Building2, tone: 'bg-slate-500/10 text-slate-600 dark:text-slate-300' },
];

const ACTION_LABELS: Record<string, string> = {
    'cash.difference': 'Diferencia de caja',
    'cash.handover': 'Rendición de efectivo',
    'cash.handover_confirmed': 'Rendición confirmada',
    'club.updated': 'Datos del club',
    'draw.bracket': 'Cuadro armado',
    'draw.generated': 'Sorteo generado',
    'draw.reset': 'Sorteo reiniciado',
    'match.result': 'Resultado de partido',
    'payment.refunded': 'Pago devuelto',
    'ranking.awarded': 'Puntos de ranking',
    'registration.withdrawn': 'Inscripción retirada',
    'reservation.cancelled': 'Reserva cancelada',
    'reservation.discount': 'Descuento aplicado',
    'reservation.charge_waived': 'Multa quitada',
    'reservation.moved': 'Reserva movida',
    'reservation.no_show': 'No se presentó',
    'sanction.applied': 'Sanción aplicada',
    'sanction.confirmed': 'Sanción confirmada',
    'sanction.lifted': 'Sanción levantada',
};

function metaFor(action: string) {
    const prefix = action.split('.')[0];
    return FILTERS.find((f) => f.value === prefix) ?? { icon: History, tone: 'bg-muted text-muted-foreground', label: prefix };
}

export default function Audit({ logs, filter }: Props) {
    const setFilter = (v: string | null) =>
        router.get(route('admin.audit'), v ? { accion: v } : {}, { preserveState: true, preserveScroll: true, replace: true });

    // Agrupar por día (created_at viene como d/m/Y H:i)
    const days: { day: string; items: Log[] }[] = [];
    for (const l of logs.data) {
        const day = l.created_at.slice(0, 10);
        const last = days[days.length - 1];
        if (last?.day === day) last.items.push(l);
        else days.push({ day, items: [l] });
    }

    return (
        <AdminLayout title="Auditoría">
            <PageHeader eyebrow="Club" title="Auditoría" description="Registro de acciones sensibles: quién hizo qué y cuándo." />

            <div className="scrollbar-none -mx-4 mt-6 flex gap-1.5 overflow-x-auto px-4 pb-1">
                <FilterChip active={!filter} onClick={() => setFilter(null)}>
                    Todo
                </FilterChip>
                {FILTERS.map((f) => (
                    <FilterChip key={f.value} active={filter === f.value} onClick={() => setFilter(filter === f.value ? null : f.value)}>
                        <f.icon className="size-3.5" /> {f.label}
                    </FilterChip>
                ))}
            </div>

            {logs.data.length === 0 ? (
                <EmptyState
                    icon={History}
                    title="Sin registros"
                    description="Aquí aparecerán cancelaciones, descuentos, sanciones, rendiciones y más."
                    className="mt-6"
                />
            ) : (
                <div className="mt-6 space-y-8">
                    {days.map((d) => (
                        <section key={d.day}>
                            <div className="bg-background/90 text-muted-foreground sticky top-14 z-10 mb-3 inline-flex rounded-full border px-3 py-1 text-xs font-bold backdrop-blur md:top-2">
                                {dayTitle(d.day)}
                            </div>
                            <ol className="relative ml-4 border-l pl-0">
                                {d.items.map((l) => (
                                    <Entry key={l.id} log={l} />
                                ))}
                            </ol>
                        </section>
                    ))}
                </div>
            )}

            <Pagination page={logs} />
        </AdminLayout>
    );
}

function Entry({ log }: { log: Log }) {
    const [open, setOpen] = useState(false);
    const meta = metaFor(log.action);
    const Icon = meta.icon;
    const changes = log.changes && (Array.isArray(log.changes) ? log.changes.length > 0 : Object.keys(log.changes).length > 0) ? log.changes : null;

    return (
        <li className="relative pb-4 pl-8 last:pb-0">
            <span className={cn('ring-background absolute top-0.5 -left-4 flex size-8 items-center justify-center rounded-full ring-4', meta.tone)}>
                <Icon className="size-4" />
            </span>
            <div className="bg-card rounded-xl border px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="text-sm font-semibold">{ACTION_LABELS[log.action] ?? log.action}</span>
                    <span className="tabular text-muted-foreground text-xs">{log.created_at.slice(11)}</span>
                </div>
                {log.description && <p className="text-muted-foreground mt-0.5 text-sm">{log.description}</p>}
                <div className="text-muted-foreground mt-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1">
                        <UserRound className="size-3" /> {log.user ?? 'Sistema'}
                    </span>
                    {changes && (
                        <button type="button" onClick={() => setOpen((v) => !v)} className="text-primary flex items-center gap-0.5 font-semibold">
                            {open ? 'Ocultar detalle' : 'Ver detalle'}
                            <ChevronDown className={cn('size-3.5 transition', open && 'rotate-180')} />
                        </button>
                    )}
                </div>
                {open && changes && <Changes data={changes} />}
            </div>
        </li>
    );
}

function Changes({ data }: { data: Record<string, unknown> | unknown[] }) {
    const entries = Array.isArray(data) ? data.map((v, i) => [String(i + 1), v] as const) : Object.entries(data);
    return (
        <dl className="bg-muted/50 mt-3 grid gap-1.5 rounded-lg p-3 text-xs">
            {entries.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[minmax(0,140px)_1fr] gap-3">
                    <dt className="text-muted-foreground truncate font-medium">{k.replace(/_/g, ' ')}</dt>
                    <dd className="min-w-0 font-mono break-words">{renderValue(v)}</dd>
                </div>
            ))}
        </dl>
    );
}

function renderValue(v: unknown): React.ReactNode {
    if (v === null || v === undefined || v === '') return <span className="text-muted-foreground">—</span>;
    if (typeof v === 'boolean') return v ? 'Sí' : 'No';
    if (typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if ('from' in o || 'to' in o || 'old' in o || 'new' in o) {
            const a = o.from ?? o.old;
            const b = o.to ?? o.new;
            return (
                <span>
                    <span className="text-rose-600 line-through dark:text-rose-400">{fmt(a)}</span> →{' '}
                    <span className="text-emerald-700 dark:text-emerald-400">{fmt(b)}</span>
                </span>
            );
        }
        return JSON.stringify(v);
    }
    return String(v);
}

function fmt(v: unknown) {
    if (v === null || v === undefined || v === '') return '—';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function dayTitle(dmy: string) {
    const [d, m, y] = dmy.split('/').map(Number);
    if (!d || !m || !y) return dmy;
    const date = new Date(y, m - 1, d, 12);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Hoy';
    if (date.toDateString() === yesterday.toDateString()) return 'Ayer';
    return new Intl.DateTimeFormat('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    }).format(date);
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition',
                active
                    ? 'border-court bg-court dark:border-primary dark:bg-primary text-white'
                    : 'bg-background text-muted-foreground hover:text-foreground',
            )}
        >
            {children}
        </button>
    );
}
