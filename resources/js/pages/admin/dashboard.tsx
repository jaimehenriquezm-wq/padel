import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { PhotoPrompt } from '@/components/padel/photo-prompt';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import AdminLayout, { useCan } from '@/layouts/admin-layout';
import { clp, clpShort, num, pct } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Reservation, SharedData, Tournament } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { ArrowRight, CalendarDays, CalendarPlus, Clock, Percent, ShieldAlert, Trophy, Wallet } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type HandoverRow = {
    user: { id: number; name: string };
    collected_cash: number;
    cash_expenses: number;
    handed: number;
    unconfirmed: number;
    pending: number;
};

interface Props {
    today: {
        income: number;
        income_by_method: Record<string, { label: string; amount: number }>;
        reservations: number;
        billed: number;
        pending: number;
        occupancy: number;
        expenses: number;
        register: { id: number; opened_at: string; opened_by: string | null; expected: Record<string, number> } | null;
        handovers: HandoverRow[];
    };
    upcoming: Reservation[];
    week_courts: { court_id: number; name: string; reservations: number; occupancy: number; revenue: number; per_day: number; rank: number }[];
    week_income: { date: string; label: string; amount: number }[];
    tournaments: (Tournament & { registrations: number })[];
    active_sanctions: number;
    show_money: boolean;
}

export default function Dashboard({ today, show_money, upcoming, week_courts, week_income, tournaments, active_sanctions }: Props) {
    const { auth } = usePage<SharedData>().props;
    const can = useCan();
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
    const firstName = auth.user?.name.split(' ')[0];
    const owed = today.handovers.reduce((s, h) => s + Math.max(h.pending, 0), 0);
    const maxRevenue = Math.max(...week_courts.map((c) => c.revenue), 1);
    const dateLabel = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

    return (
        <AdminLayout title="Inicio">
            <PhotoPrompt />
            <PageHeader
                eyebrow={dateLabel}
                title={`${greeting}, ${firstName}`}
                description="Así va el día en el club."
                actions={
                    <>
                        {can('cash.view') && (
                            <Button asChild variant="outline">
                                <Link href={route('admin.cash.index')}>
                                    <Wallet /> Caja
                                </Link>
                            </Button>
                        )}
                        {can('reservations.manage') && (
                            <Button asChild>
                                <Link href={route('admin.reservations.grid')}>
                                    <CalendarPlus /> Nueva reserva
                                </Link>
                            </Button>
                        )}
                    </>
                }
            />

            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {show_money && (
                    <StatCard
                        label="Cobrado hoy"
                        value={clp(today.income)}
                        icon={Wallet}
                        tone="success"
                        hint={today.expenses ? `Gastos del día: ${clp(today.expenses)}` : 'Sin gastos registrados'}
                    />
                )}
                <StatCard label="Reservas hoy" value={num(today.reservations)} icon={CalendarDays} hint={`Por cobrar: ${clp(today.billed)}`} />
                <StatCard label="Ocupación" value={pct(today.occupancy)} icon={Percent} tone="ball">
                    <div className="bg-muted mt-3 h-1.5 overflow-hidden rounded-full">
                        <div className="bg-ball h-full rounded-full" style={{ width: `${Math.min(today.occupancy, 100)}%` }} />
                    </div>
                </StatCard>
                <StatCard
                    label="Saldo pendiente"
                    value={clp(today.pending)}
                    icon={Clock}
                    tone={today.pending > 0 ? 'warning' : 'muted'}
                    hint="De las reservas de hoy"
                />
            </div>

            {show_money && (
                <div className="mt-6 grid gap-6 lg:grid-cols-3">
                    {/* Ingresos 14 días */}
                    <div className="bg-card rounded-2xl border p-5 lg:col-span-2">
                        <SectionTitle>Ingresos de los últimos 14 días</SectionTitle>
                        <div className="h-56">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={week_income} margin={{ left: -8, right: 8, top: 8 }}>
                                    <defs>
                                        <linearGradient id="inc" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                                            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid vertical={false} stroke="var(--border)" />
                                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" />
                                    <YAxis
                                        tickFormatter={(v) => clpShort(v)}
                                        tickLine={false}
                                        axisLine={false}
                                        fontSize={11}
                                        width={70}
                                        stroke="var(--muted-foreground)"
                                    />
                                    <Tooltip
                                        formatter={(v) => [clp(Number(v)), 'Cobrado']}
                                        contentStyle={{
                                            borderRadius: 12,
                                            border: '1px solid var(--border)',
                                            background: 'var(--popover)',
                                            fontSize: 12,
                                        }}
                                    />
                                    <Area type="monotone" dataKey="amount" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#inc)" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Rendiciones: lo que más le importa al dueño */}
                    <div className="bg-card rounded-2xl border p-5">
                        <SectionTitle
                            action={
                                <Link href={route('admin.cash.index')} className="text-primary text-xs font-semibold hover:underline">
                                    Ver caja
                                </Link>
                            }
                        >
                            Efectivo por rendir
                        </SectionTitle>
                        {today.register && (
                            <div className="mb-4 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                                Caja abierta a las {today.register.opened_at} por {today.register.opened_by}. Debería haber{' '}
                                <strong>{clp(today.register.expected.cash ?? 0)}</strong> en efectivo.
                            </div>
                        )}
                        {today.handovers.length === 0 ? (
                            <p className="text-muted-foreground text-sm">Nadie tiene efectivo pendiente.</p>
                        ) : (
                            <>
                                <div className="tabular font-display text-3xl font-bold">{clp(owed)}</div>
                                <div className="text-muted-foreground mb-4 text-xs">en manos del personal</div>
                                <ul className="space-y-3">
                                    {today.handovers.map((h) => (
                                        <li key={h.user.id} className="flex items-center justify-between gap-2 text-sm">
                                            <div className="min-w-0">
                                                <div className="truncate font-medium">{h.user.name}</div>
                                                <div className="text-muted-foreground text-xs">
                                                    Rendido {clp(h.handed)}
                                                    {h.unconfirmed > 0 && (
                                                        <span className="text-amber-600"> · {clp(h.unconfirmed)} sin confirmar</span>
                                                    )}
                                                </div>
                                            </div>
                                            <span
                                                className={cn(
                                                    'tabular shrink-0 font-semibold',
                                                    h.pending > 0 ? 'text-amber-600' : 'text-emerald-600',
                                                )}
                                            >
                                                {h.pending > 0 ? clp(h.pending) : 'Al día'}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                </div>
            )}

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
                {/* Próximas reservas */}
                <div className="bg-card rounded-2xl border lg:col-span-2">
                    <div className="flex items-center justify-between border-b px-5 py-4">
                        <h2 className="font-bold">Próximas reservas de hoy</h2>
                        <Link
                            href={route('admin.reservations.grid')}
                            className="text-primary flex items-center gap-1 text-xs font-semibold hover:underline"
                        >
                            Ver grilla <ArrowRight className="size-3" />
                        </Link>
                    </div>
                    {upcoming.length === 0 ? (
                        <EmptyState icon={CalendarDays} title="No quedan reservas hoy" className="m-5" />
                    ) : (
                        <ul className="divide-y">
                            {upcoming.map((r) => (
                                <li key={r.id} className="flex items-center gap-4 px-5 py-3">
                                    <div className="tabular w-14 shrink-0 text-center">
                                        <div className="font-display text-lg leading-none font-bold">{r.start}</div>
                                        <div className="text-muted-foreground text-[11px]">{r.end}</div>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate font-medium">{r.holder}</div>
                                        <div className="text-muted-foreground truncate text-xs">
                                            {r.court}
                                            {r.coach && ` · Clase con ${r.coach.short}`}
                                        </div>
                                    </div>
                                    {r.balance > 0 ? (
                                        <EnumBadge tone="warning">Debe {clp(r.balance)}</EnumBadge>
                                    ) : (
                                        <EnumBadge tone="success">Pagada</EnumBadge>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="space-y-6">
                    {/* Canchas de la semana */}
                    <div className="bg-card rounded-2xl border p-5">
                        <SectionTitle>Canchas · últimos 7 días</SectionTitle>
                        <ul className="space-y-4">
                            {week_courts.map((c) => (
                                <li key={c.court_id}>
                                    <div className="flex items-baseline justify-between text-sm">
                                        <span className="font-semibold">
                                            {c.rank === 1 && <span className="mr-1">🏆</span>}
                                            {c.name}
                                        </span>
                                        {show_money ? (
                                            <span className="tabular font-semibold">{clp(c.revenue)}</span>
                                        ) : (
                                            <span className="tabular text-muted-foreground text-xs">{pct(c.occupancy)}</span>
                                        )}
                                    </div>
                                    <div className="bg-muted mt-1.5 h-2 overflow-hidden rounded-full">
                                        <div
                                            className={cn('h-full rounded-full', c.rank === 1 ? 'bg-ball' : 'bg-primary/70')}
                                            style={{ width: `${show_money ? (c.revenue / maxRevenue) * 100 : Math.min(c.occupancy, 100)}%` }}
                                        />
                                    </div>
                                    <div className="text-muted-foreground mt-1 text-[11px]">
                                        {c.reservations} reservas · {num(c.per_day)} por día · {pct(c.occupancy)} ocupación
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Torneos */}
                    <div className="bg-card rounded-2xl border p-5">
                        <SectionTitle>Torneos activos</SectionTitle>
                        {tournaments.length === 0 ? (
                            <p className="text-muted-foreground text-sm">No hay torneos en curso.</p>
                        ) : (
                            <ul className="space-y-3">
                                {tournaments.map((t) => (
                                    <li key={t.id}>
                                        <Link
                                            href={route('admin.tournaments.show', t.slug)}
                                            className="hover:bg-muted -m-2 flex items-center gap-3 rounded-xl p-2"
                                        >
                                            <div className="bg-ball/25 dark:text-ball flex size-9 items-center justify-center rounded-lg text-lime-800">
                                                <Trophy className="size-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-sm font-semibold">{t.name}</div>
                                                <div className="text-muted-foreground text-xs">
                                                    {t.date_range} · {t.registrations} inscritos
                                                </div>
                                            </div>
                                            <EnumBadge value={t.status} />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {active_sanctions > 0 && can('sanctions.manage') && (
                        <Link
                            href={route('admin.sanctions.index')}
                            className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
                        >
                            <ShieldAlert className="size-5 shrink-0" />
                            <span>
                                <strong>{active_sanctions}</strong> {active_sanctions === 1 ? 'jugador suspendido' : 'jugadores suspendidos'} en este
                                momento.
                            </span>
                        </Link>
                    )}
                </div>
            </div>
        </AdminLayout>
    );
}
