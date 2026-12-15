import { ClubLogo } from '@/components/padel/club-logo';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { PageHeader } from '@/components/padel/page-header';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import PlatformLayout from '@/layouts/platform-layout';
import { clp, dateLabel, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    Building2,
    CalendarDays,
    CheckCircle2,
    ExternalLink,
    LayoutDashboard,
    MapPin,
    Pencil,
    Plus,
    Search,
    SquareStack,
    TrendingUp,
    Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';

type PlatformClub = {
    id: number;
    name: string;
    slug: string;
    city: string | null;
    logo: string | null;
    color: string | null;
    status: 'trial' | 'active' | 'suspended';
    status_label: string;
    edition: 'full' | 'tournaments';
    edition_label: string;
    billing_cycle: 'monthly' | 'annual';
    plan_price: number;
    paid_until: string | null;
    overdue: boolean;
    courts: number;
    members: number;
    reservations_month: number;
    url: string;
    admin_url: string;
};

const statusTone: Record<string, string> = { trial: 'info', active: 'success', suspended: 'danger' };

export default function PlatformClubs({
    clubs,
    totals,
}: {
    clubs: PlatformClub[];
    totals: { clubs: number; active: number; mrr: number; overdue: number };
}) {
    const [q, setQ] = useState('');
    const [filter, setFilter] = useState<'all' | 'active' | 'trial' | 'suspended' | 'overdue'>('all');

    const list = useMemo(() => {
        const term = q.trim().toLowerCase();
        return clubs.filter((c) => {
            if (term && !`${c.name} ${c.slug} ${c.city ?? ''}`.toLowerCase().includes(term)) return false;
            if (filter === 'overdue') return c.overdue;
            if (filter !== 'all') return c.status === filter;
            return true;
        });
    }, [clubs, q, filter]);

    const filters: { key: typeof filter; label: string; count: number }[] = [
        { key: 'all', label: 'Todos', count: clubs.length },
        { key: 'active', label: 'Activos', count: clubs.filter((c) => c.status === 'active').length },
        { key: 'trial', label: 'En prueba', count: clubs.filter((c) => c.status === 'trial').length },
        { key: 'suspended', label: 'Suspendidos', count: clubs.filter((c) => c.status === 'suspended').length },
        { key: 'overdue', label: 'Con pago vencido', count: totals.overdue },
    ];

    return (
        <PlatformLayout title="Clubes">
            <PageHeader
                eyebrow="Plataforma"
                title="Clubes"
                description="Alta de clubes, estado de sus suscripciones y acceso a cada panel."
                actions={
                    <Button asChild>
                        <Link href={route('platform.clubs.create')}>
                            <Plus /> Nuevo club
                        </Link>
                    </Button>
                }
            />

            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Clubes" value={num(totals.clubs)} icon={Building2} hint={`${totals.clubs - totals.active} sin suscripción activa`} />
                <StatCard label="Activos" value={num(totals.active)} icon={CheckCircle2} tone="success" />
                <StatCard
                    label="Ingreso mensual"
                    value={clp(totals.mrr)}
                    icon={TrendingUp}
                    tone="ball"
                    hint="Recurrente de clubes activos (anuales ÷ 12)"
                />
                <StatCard
                    label="Pagos vencidos"
                    value={num(totals.overdue)}
                    icon={AlertTriangle}
                    tone={totals.overdue ? 'danger' : 'muted'}
                    hint={totals.overdue ? 'Revisa y registra sus pagos' : 'Todos al día'}
                />
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                    {filters.map((f) => (
                        <button
                            key={f.key}
                            onClick={() => setFilter(f.key)}
                            className={cn(
                                'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors',
                                filter === f.key
                                    ? 'bg-court dark:bg-primary dark:text-primary-foreground text-white'
                                    : 'bg-muted text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {f.label}
                            <span className={cn('tabular rounded-full px-1.5 text-[11px]', filter === f.key ? 'bg-white/20' : 'bg-background')}>
                                {f.count}
                            </span>
                        </button>
                    ))}
                </div>
                <div className="relative sm:w-64">
                    <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Buscar club o ciudad"
                        className="border-input bg-background focus-visible:ring-ring h-10 w-full rounded-full border pr-3 pl-9 text-sm focus-visible:ring-2 focus-visible:outline-none"
                    />
                </div>
            </div>

            {list.length === 0 ? (
                <EmptyState
                    icon={Building2}
                    title="No hay clubes que mostrar"
                    description={clubs.length ? 'Prueba con otro filtro o búsqueda.' : 'Crea el primer club de la plataforma.'}
                    className="mt-6"
                />
            ) : (
                <div className="mt-6 grid gap-4 md:grid-cols-2">
                    {list.map((c) => (
                        <ClubCard key={c.id} club={c} />
                    ))}
                </div>
            )}
        </PlatformLayout>
    );
}

function ClubCard({ club: c }: { club: PlatformClub }) {
    const host = (() => {
        try {
            const u = new URL(c.url);
            return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
        } catch {
            return c.slug;
        }
    })();

    return (
        <div
            className="bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs transition-shadow hover:shadow-md"
            style={{ '--club': c.color ?? undefined } as React.CSSProperties}
        >
            <div className="bg-club h-1.5" />
            <div className="flex items-start gap-4 p-5">
                <ClubLogo name={c.name} logo={c.logo} color={c.color} className="size-14 rounded-2xl border" />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <Link href={route('platform.clubs.edit', c.id)} className="font-display truncate text-lg font-bold hover:underline">
                            {c.name}
                        </Link>
                        <EnumBadge tone={statusTone[c.status]}>{c.status_label}</EnumBadge>
                        {c.edition === 'tournaments' && <EnumBadge tone="warning">{c.edition_label}</EnumBadge>}
                    </div>
                    <div className="text-muted-foreground mt-0.5 truncate font-mono text-xs">{host}</div>
                    {c.city && (
                        <div className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
                            <MapPin className="size-3" /> {c.city}
                        </div>
                    )}
                </div>
            </div>

            <div className="bg-muted/60 mx-5 grid grid-cols-3 divide-x rounded-xl py-2.5 text-center">
                <Metric icon={SquareStack} value={num(c.courts)} label="canchas" />
                <Metric icon={Users} value={num(c.members)} label="jugadores" />
                <Metric icon={CalendarDays} value={num(c.reservations_month)} label="reservas del mes" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 text-sm">
                <div>
                    <span className="tabular font-semibold">{c.plan_price ? clp(c.plan_price) : 'Sin precio'}</span>
                    <span className="text-muted-foreground"> / {c.billing_cycle === 'annual' ? 'año' : 'mes'}</span>
                </div>
                {c.paid_until ? (
                    <span
                        className={cn(
                            'flex items-center gap-1.5 text-xs font-semibold',
                            c.overdue ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
                        )}
                    >
                        {c.overdue ? <AlertTriangle className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
                        {c.overdue ? 'Vencido el ' : 'Pagado hasta el '}
                        {dateLabel(c.paid_until, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                ) : (
                    <span className="text-muted-foreground text-xs">Sin pagos registrados</span>
                )}
            </div>

            <div className="mt-auto flex gap-2 p-5 pt-4">
                <Button asChild size="sm" variant="outline" className="flex-1">
                    <Link href={route('platform.clubs.edit', c.id)}>
                        <Pencil /> Editar
                    </Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="flex-1">
                    <a href={c.url} target="_blank" rel="noreferrer">
                        <ExternalLink /> Sitio
                    </a>
                </Button>
                <Button asChild size="sm" className="flex-1">
                    <a href={c.admin_url}>
                        <LayoutDashboard /> Panel
                    </a>
                </Button>
            </div>
        </div>
    );
}

function Metric({ icon: Icon, value, label }: { icon: React.ComponentType<{ className?: string }>; value: string; label: string }) {
    return (
        <div className="px-2">
            <div className="tabular font-display flex items-center justify-center gap-1 text-lg font-bold">
                <Icon className="text-muted-foreground size-3.5" />
                {value}
            </div>
            <div className="text-muted-foreground truncate text-[11px]">{label}</div>
        </div>
    );
}
