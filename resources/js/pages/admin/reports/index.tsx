import { EmptyState } from '@/components/padel/empty-state';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { daysBetween, longDate, PeriodPicker } from '@/components/padel/period-picker';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AdminLayout from '@/layouts/admin-layout';
import { axis, bucketize, tooltipStyle, useSeries } from '@/lib/chart';
import { clp, clpShort, initials, num, pct } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    BadgePercent,
    CalendarDays,
    CalendarX,
    Clock,
    Download,
    GraduationCap,
    type LucideIcon,
    Percent,
    Receipt,
    SquareStack,
    TrendingDown,
    TrendingUp,
    Trophy,
    UserMinus,
    UserPlus,
    Users,
    Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/* ─── Tipos (ReportService) ─────────────────────────────────────────── */

type CourtRow = {
    court_id: number;
    name: string;
    description: string;
    reservations: number;
    per_day: number;
    hours: number;
    blocked_hours: number;
    occupancy: number;
    revenue: number;
    revenue_per_open_hour: number;
    classes: number;
    cancelled: number;
    rank: number;
};
type DailyRow = { date: string; label: string; [court: string]: string | number };
type HeatCell = { weekday: number; hour: number; occupancy: number };
type Income = {
    total: number;
    by_concept: Record<string, number>;
    by_method: Record<string, { label: string; amount: number }>;
    daily: { date: string; label: string; amount: number }[];
    discounts: { count: number; amount: number; courtesies: number; by_user: Record<string, number> };
    expenses: { total: number; by_category: Record<string, number> };
    result: number;
    pending_balance: number;
};
type CoachRow = { coach_id: number; name: string | null; classes: number; hours: number; students: number; revenue: number; owed: number };
type Players = {
    frequent: { name: string | null; reservations: number; spent: number }[];
    inactive: { name: string | null; last_at: string; reservations: number }[];
    new_players: number;
    cancellation_rate: number;
    no_show_rate: number;
};

interface Props {
    from: string;
    to: string;
    courts: CourtRow[];
    daily: { courts: string[]; days: DailyRow[] };
    heatmap: HeatCell[];
    income: Income;
    coaches: CoachRow[];
    players: Players;
}

/* ─── Página ────────────────────────────────────────────────────────── */

export default function Reports(props: Props) {
    const { from, to } = props;
    const [loading, setLoading] = useState(false);
    const [tab, setTab] = useState(() => (typeof window !== 'undefined' && window.location.hash ? window.location.hash.slice(1) : 'canchas'));

    const days = daysBetween(from, to);

    return (
        <AdminLayout title="Reportes">
            <PageHeader
                eyebrow="Reportes"
                title="¿Cómo va el club?"
                description={
                    <>
                        Del {longDate(from)} al {longDate(to)} · {days} {days === 1 ? 'día' : 'días'}
                    </>
                }
                actions={
                    <Button asChild variant="outline">
                        <a href={route('admin.reports.export', { desde: from, hasta: to })}>
                            <Download /> Exportar CSV
                        </a>
                    </Button>
                }
            />

            <div className="mt-6">
                <PeriodPicker from={from} to={to} routeName="admin.reports.index" onLoading={setLoading} />
            </div>

            <Tabs
                value={tab}
                onValueChange={(v) => {
                    setTab(v);
                    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${v}`);
                }}
                className={cn('mt-6 transition-opacity', loading && 'pointer-events-none opacity-60')}
            >
                <TabsList className="h-11">
                    <TabsTrigger value="canchas" className="px-4">
                        <SquareStack /> Canchas
                    </TabsTrigger>
                    <TabsTrigger value="ingresos" className="px-4">
                        <Wallet /> Ingresos
                    </TabsTrigger>
                    <TabsTrigger value="profesores" className="px-4">
                        <GraduationCap /> Profesores
                    </TabsTrigger>
                    <TabsTrigger value="jugadores" className="px-4">
                        <Users /> Jugadores
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="canchas" className="mt-6">
                    <CourtsTab courts={props.courts} daily={props.daily} heatmap={props.heatmap} days={days} />
                </TabsContent>
                <TabsContent value="ingresos" className="mt-6">
                    <IncomeTab income={props.income} />
                </TabsContent>
                <TabsContent value="profesores" className="mt-6">
                    <CoachesTab coaches={props.coaches} />
                </TabsContent>
                <TabsContent value="jugadores" className="mt-6">
                    <PlayersTab players={props.players} />
                </TabsContent>
            </Tabs>
        </AdminLayout>
    );
}

/* ─── Canchas ───────────────────────────────────────────────────────── */

function CourtsTab({ courts, daily, heatmap, days }: { courts: CourtRow[]; daily: Props['daily']; heatmap: HeatCell[]; days: number }) {
    const color = useSeries();
    // El color sigue a la cancha (orden de la cancha en el club), no a su lugar en el ranking.
    const colorOf = useMemo(() => {
        const names = daily.courts.length ? daily.courts : courts.map((c) => c.name);
        return (name: string) => color(Math.max(0, names.indexOf(name)));
    }, [daily.courts, courts, color]);

    const totalRes = courts.reduce((s, c) => s + c.reservations, 0);
    const totalRevenue = courts.reduce((s, c) => s + c.revenue, 0);
    const totalHours = courts.reduce((s, c) => s + c.hours, 0);
    const avgOcc = courts.length ? courts.reduce((s, c) => s + c.occupancy, 0) / courts.length : 0;
    const top = courts[0];
    const series = useMemo(() => bucketize(daily.days, daily.courts, (r) => r.label as string), [daily]);

    if (courts.length === 0) return <EmptyState icon={SquareStack} title="El club aún no tiene canchas" />;

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                    label="Reservas"
                    value={num(totalRes)}
                    icon={CalendarDays}
                    hint={`${num(totalRes / Math.max(days, 1))} por día en promedio`}
                />
                <StatCard
                    label="Ingresos por canchas"
                    value={clp(totalRevenue)}
                    icon={Wallet}
                    tone="success"
                    hint="Valor de las reservas del período"
                />
                <StatCard label="Ocupación promedio" value={pct(avgOcc)} icon={Percent} tone="ball" hint={`${num(totalHours)} horas jugadas`}>
                    <div className="bg-muted mt-3 h-1.5 overflow-hidden rounded-full">
                        <div className="bg-ball h-full rounded-full" style={{ width: `${Math.min(avgOcc, 100)}%` }} />
                    </div>
                </StatCard>
                <StatCard
                    label="Cancha más rentable"
                    value={top && top.revenue > 0 ? top.name : '—'}
                    icon={Trophy}
                    tone="warning"
                    hint={top && top.revenue > 0 ? `${clp(top.revenue)} · ${pct(top.occupancy)} ocupación` : 'Sin reservas en el período'}
                />
            </div>

            {/* Ranking */}
            <div>
                <SectionTitle>Ranking de canchas</SectionTitle>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {courts.map((c) => (
                        <CourtCard key={c.court_id} court={c} color={colorOf(c.name)} share={totalRevenue ? (c.revenue / totalRevenue) * 100 : 0} />
                    ))}
                </div>
            </div>

            {/* Reservas por día */}
            <div className="bg-card rounded-2xl border p-5 shadow-xs">
                <SectionTitle
                    action={<span className="text-muted-foreground text-xs">{days > 180 ? 'Por mes' : days > 45 ? 'Por semana' : 'Por día'}</span>}
                >
                    Reservas por cancha
                </SectionTitle>
                {totalRes === 0 ? (
                    <EmptyState icon={CalendarDays} title="Sin reservas en el período" className="border-none" />
                ) : (
                    <div className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={series} margin={{ left: -16, right: 8, top: 8 }} barCategoryGap={series.length > 20 ? '15%' : '25%'}>
                                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={12} />
                                <YAxis {...axis} allowDecimals={false} width={44} />
                                <Tooltip {...tooltipStyle} formatter={(v, name) => [`${num(Number(v))} reservas`, name]} />
                                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                                {daily.courts.map((name, i) => (
                                    <Bar
                                        key={name}
                                        dataKey={name}
                                        stackId="c"
                                        fill={colorOf(name)}
                                        stroke="var(--card)"
                                        strokeWidth={1}
                                        radius={i === daily.courts.length - 1 ? [4, 4, 0, 0] : 0}
                                        maxBarSize={36}
                                    />
                                ))}
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </div>

            <Heatmap cells={heatmap} />
        </div>
    );
}

function CourtCard({ court: c, color, share }: { court: CourtRow; color: string; share: number }) {
    const first = c.rank === 1 && c.revenue > 0;
    return (
        <div className={cn('bg-card relative overflow-hidden rounded-2xl border p-5 shadow-xs', first && 'ring-ball ring-2')}>
            {first && <div className="bg-ball/20 absolute -top-10 -right-10 size-28 rounded-full blur-2xl" />}
            <div className="relative flex items-start gap-3">
                <span
                    className={cn(
                        'font-display flex size-10 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold',
                        first ? 'bg-ball text-ball-foreground' : 'bg-muted text-muted-foreground',
                    )}
                >
                    {first ? <Trophy className="size-5" /> : c.rank}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                        <span className="font-display truncate text-lg font-bold">{c.name}</span>
                    </div>
                    <div className="text-muted-foreground truncate text-xs">{c.description}</div>
                </div>
            </div>

            <div className="relative mt-4 flex items-end justify-between gap-2">
                <div>
                    <div className="tabular font-display text-2xl font-bold">{clp(c.revenue)}</div>
                    <div className="text-muted-foreground text-xs">{pct(share)} de los ingresos por canchas</div>
                </div>
                <div className="text-right">
                    <div className="tabular font-display text-xl font-bold">{pct(c.occupancy)}</div>
                    <div className="text-muted-foreground text-xs">ocupación</div>
                </div>
            </div>
            <div className="bg-muted relative mt-2 h-2 overflow-hidden rounded-full">
                <div className="h-full rounded-full" style={{ width: `${Math.min(c.occupancy, 100)}%`, background: color }} />
            </div>

            <dl className="relative mt-4 grid grid-cols-3 gap-x-3 gap-y-3 text-center">
                <Mini label="Reservas" value={num(c.reservations)} />
                <Mini label="Por día" value={num(c.per_day)} />
                <Mini label="Horas" value={num(c.hours)} />
                <Mini label="$ por hora abierta" value={clpShort(c.revenue_per_open_hour)} />
                <Mini label="Clases" value={num(c.classes)} />
                <Mini label="Canceladas" value={num(c.cancelled)} warn={c.cancelled > 0} />
            </dl>
            {c.blocked_hours > 0 && (
                <div className="text-muted-foreground relative mt-3 text-[11px]">
                    Incluye {num(c.blocked_hours)} h bloqueadas (torneos y mantención).
                </div>
            )}
        </div>
    );
}

function Mini({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
    return (
        <div className="bg-muted/60 rounded-lg px-1 py-1.5">
            <dd className={cn('tabular text-sm font-bold', warn && 'text-amber-600 dark:text-amber-400')}>{value}</dd>
            <dt className="text-muted-foreground truncate text-[10px]">{label}</dt>
        </div>
    );
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAYS_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

function Heatmap({ cells }: { cells: HeatCell[] }) {
    const hours = Array.from(new Set(cells.map((c) => c.hour))).sort((a, b) => a - b);
    const map = new Map(cells.map((c) => [`${c.weekday}-${c.hour}`, c.occupancy]));
    const max = Math.max(1, ...cells.map((c) => c.occupancy));
    const [hover, setHover] = useState<HeatCell | null>(null);

    // Horas punta: las 3 celdas más ocupadas
    const peaks = [...cells]
        .filter((c) => c.occupancy > 0)
        .sort((a, b) => b.occupancy - a.occupancy)
        .slice(0, 3);

    const shade = (v: number) => (v <= 0 ? 'var(--muted)' : `color-mix(in oklab, var(--chart-1) ${Math.round(15 + (v / max) * 85)}%, var(--card))`);

    return (
        <div className="bg-card rounded-2xl border p-5 shadow-xs">
            <SectionTitle
                action={
                    <span className="text-muted-foreground hidden text-xs sm:block">
                        {hover ? (
                            <>
                                <strong className="text-foreground">
                                    {WEEKDAYS_LONG[hover.weekday - 1]} {hover.hour}:00
                                </strong>{' '}
                                · {pct(hover.occupancy)} ocupado
                            </>
                        ) : (
                            'Pasa el cursor por una celda'
                        )}
                    </span>
                }
            >
                Ocupación por día y hora
            </SectionTitle>
            {hours.length === 0 ? (
                <EmptyState icon={Clock} title="Sin datos de ocupación" className="border-none" />
            ) : (
                <>
                    <div className="scrollbar-none overflow-x-auto">
                        <div className="grid min-w-[640px] gap-1" style={{ gridTemplateColumns: `40px repeat(${hours.length}, minmax(0, 1fr))` }}>
                            <div />
                            {hours.map((h) => (
                                <div key={h} className="tabular text-muted-foreground pb-1 text-center text-[10px]">
                                    {h}
                                </div>
                            ))}
                            {WEEKDAYS.map((d, i) => (
                                <div key={d} className="contents">
                                    <div className="text-muted-foreground flex items-center text-xs font-semibold">{d}</div>
                                    {hours.map((h) => {
                                        const v = map.get(`${i + 1}-${h}`) ?? 0;
                                        const strong = v / max > 0.6;
                                        return (
                                            <div
                                                key={h}
                                                onMouseEnter={() => setHover({ weekday: i + 1, hour: h, occupancy: v })}
                                                onMouseLeave={() => setHover(null)}
                                                title={`${WEEKDAYS_LONG[i]} ${h}:00 · ${v}% ocupado`}
                                                className={cn(
                                                    'tabular hover:ring-foreground/30 flex aspect-[4/3] items-center justify-center rounded-md text-[10px] font-semibold transition-transform hover:scale-110 hover:ring-2',
                                                    strong ? 'text-white' : 'hover:text-foreground text-transparent',
                                                )}
                                                style={{ background: shade(v) }}
                                            >
                                                {v > 0 ? v : ''}
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="text-muted-foreground flex items-center gap-2 text-[11px]">
                            0%
                            <div className="h-2 w-32 rounded-full" style={{ background: `linear-gradient(90deg, var(--muted), ${shade(max)})` }} />
                            {max}%
                        </div>
                        {peaks.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="text-muted-foreground">Horas punta:</span>
                                {peaks.map((p) => (
                                    <span
                                        key={`${p.weekday}-${p.hour}`}
                                        className="bg-primary/10 text-primary rounded-full px-2 py-0.5 font-semibold"
                                    >
                                        {WEEKDAYS[p.weekday - 1]} {p.hour}:00 · {p.occupancy}%
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

/* ─── Ingresos ──────────────────────────────────────────────────────── */

function IncomeTab({ income }: { income: Income }) {
    const color = useSeries();
    const daily = useMemo(() => bucketize(income.daily, ['amount'], (r) => r.label), [income.daily]);
    const concepts = Object.entries(income.by_concept)
        .map(([name, amount]) => ({ name, amount }))
        .filter((c) => c.amount > 0)
        .sort((a, b) => b.amount - a.amount);
    const methods = Object.values(income.by_method)
        .filter((m) => m.amount > 0)
        .sort((a, b) => b.amount - a.amount);
    const expenses = Object.entries(income.expenses.by_category)
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount);
    const discountUsers = Object.entries(income.discounts.by_user).sort((a, b) => b[1] - a[1]);
    const positive = income.result >= 0;

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Cobrado" value={clp(income.total)} icon={Wallet} tone="success" hint="Pagos recibidos en el período" />
                <StatCard label="Gastos" value={clp(income.expenses.total)} icon={Receipt} tone="muted" />
                <StatCard
                    label="Resultado"
                    value={clp(income.result)}
                    icon={positive ? TrendingUp : TrendingDown}
                    tone={positive ? 'ball' : 'danger'}
                    hint={income.total ? `Margen ${pct((income.result / income.total) * 100)}` : 'Cobrado menos gastos'}
                />
                <StatCard
                    label="Por cobrar del período"
                    value={clp(income.pending_balance)}
                    icon={Clock}
                    tone={income.pending_balance > 0 ? 'warning' : 'muted'}
                    hint="Reservas (también de invitados), inscripciones y consumos del período con saldo"
                />
            </div>

            <div className="bg-card rounded-2xl border p-5 shadow-xs">
                <SectionTitle>Ingresos cobrados</SectionTitle>
                {income.total === 0 ? (
                    <EmptyState icon={Wallet} title="Sin pagos en el período" className="border-none" />
                ) : (
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={daily} margin={{ left: -8, right: 8, top: 8 }}>
                                <defs>
                                    <linearGradient id="rep-inc" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                                        <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={16} />
                                <YAxis {...axis} tickFormatter={(v) => clpShort(Number(v))} width={72} />
                                <Tooltip
                                    {...tooltipStyle}
                                    cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }}
                                    formatter={(v) => [clp(Number(v)), 'Cobrado']}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="amount"
                                    stroke="var(--chart-1)"
                                    strokeWidth={2}
                                    fill="url(#rep-inc)"
                                    activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--card)' }}
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                {/* Por concepto */}
                <div className="bg-card rounded-2xl border p-5 shadow-xs">
                    <SectionTitle>Por concepto</SectionTitle>
                    {concepts.length === 0 ? (
                        <p className="text-muted-foreground text-sm">Sin ingresos en el período.</p>
                    ) : (
                        <div className="flex flex-col items-center gap-6 sm:flex-row">
                            <div className="relative size-44 shrink-0">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={concepts}
                                            dataKey="amount"
                                            nameKey="name"
                                            innerRadius="68%"
                                            outerRadius="100%"
                                            paddingAngle={2}
                                            cornerRadius={4}
                                            stroke="var(--card)"
                                            strokeWidth={2}
                                        >
                                            {concepts.map((c, i) => (
                                                <Cell key={c.name} fill={color(i)} />
                                            ))}
                                        </Pie>
                                        <Tooltip {...tooltipStyle} formatter={(v, name) => [clp(Number(v)), name]} />
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                                    <span className="tabular font-display text-lg font-bold">{clpShort(income.total)}</span>
                                    <span className="text-muted-foreground text-[10px]">total</span>
                                </div>
                            </div>
                            <ul className="w-full space-y-2.5">
                                {concepts.map((c, i) => (
                                    <li key={c.name} className="flex items-center gap-2.5 text-sm">
                                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color(i) }} />
                                        <span className="flex-1 font-medium">{c.name}</span>
                                        <span className="text-muted-foreground text-xs">{pct((c.amount / income.total) * 100)}</span>
                                        <span className="tabular w-24 text-right font-semibold">{clp(c.amount)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>

                {/* Por medio de pago */}
                <div className="bg-card rounded-2xl border p-5 shadow-xs">
                    <SectionTitle>Por medio de pago</SectionTitle>
                    {methods.length === 0 ? (
                        <p className="text-muted-foreground text-sm">Sin ingresos en el período.</p>
                    ) : (
                        <HBars rows={methods.map((m) => ({ label: m.label, value: m.amount }))} total={income.total} />
                    )}
                </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                {/* Descuentos */}
                <div className="bg-card rounded-2xl border p-5 shadow-xs">
                    <SectionTitle>Descuentos y cortesías</SectionTitle>
                    <div className="grid grid-cols-3 gap-3">
                        <BigFigure icon={BadgePercent} label="Reservas con descuento" value={num(income.discounts.count)} />
                        <BigFigure icon={Wallet} label="Monto descontado" value={clp(income.discounts.amount)} />
                        <BigFigure icon={Trophy} label="Cortesías" value={num(income.discounts.courtesies)} />
                    </div>
                    {discountUsers.length > 0 && (
                        <>
                            <div className="text-muted-foreground mt-5 mb-2 text-xs font-semibold tracking-wide uppercase">Quién los otorgó</div>
                            <ul className="divide-y">
                                {discountUsers.map(([name, amount]) => (
                                    <li key={name} className="flex items-center gap-3 py-2 text-sm">
                                        <span className="bg-muted flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold">
                                            {initials(name)}
                                        </span>
                                        <span className="flex-1 truncate">{name}</span>
                                        <span className="tabular font-semibold">{clp(amount)}</span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </div>

                {/* Gastos */}
                <div className="bg-card rounded-2xl border p-5 shadow-xs">
                    <SectionTitle action={<span className="tabular text-sm font-semibold">{clp(income.expenses.total)}</span>}>
                        Gastos por categoría
                    </SectionTitle>
                    {expenses.length === 0 ? (
                        <p className="text-muted-foreground text-sm">No se registraron gastos en el período.</p>
                    ) : (
                        <HBars rows={expenses.map((e) => ({ label: e.name, value: e.amount }))} total={income.expenses.total} tone="var(--chart-4)" />
                    )}
                </div>
            </div>
        </div>
    );
}

function HBars({ rows, total, tone = 'var(--chart-1)' }: { rows: { label: string; value: number }[]; total: number; tone?: string }) {
    const max = Math.max(1, ...rows.map((r) => r.value));
    return (
        <ul className="space-y-4">
            {rows.map((r) => (
                <li key={r.label} className="group">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium">{r.label}</span>
                        <span>
                            <span className="text-muted-foreground mr-2 text-xs">{pct(total ? (r.value / total) * 100 : 0)}</span>
                            <span className="tabular font-semibold">{clp(r.value)}</span>
                        </span>
                    </div>
                    <div className="bg-muted mt-1.5 h-2.5 overflow-hidden rounded-full">
                        <div
                            className="h-full rounded-full transition-all group-hover:opacity-80"
                            style={{ width: `${(r.value / max) * 100}%`, background: tone }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

function BigFigure({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
    return (
        <div className="bg-muted/60 rounded-xl p-3">
            <Icon className="text-muted-foreground size-4" />
            <div className="tabular font-display mt-2 truncate text-lg font-bold">{value}</div>
            <div className="text-muted-foreground text-[11px] leading-tight">{label}</div>
        </div>
    );
}

/* ─── Profesores ────────────────────────────────────────────────────── */

function CoachesTab({ coaches }: { coaches: CoachRow[] }) {
    if (coaches.length === 0)
        return (
            <EmptyState
                icon={GraduationCap}
                title="Sin clases en el período"
                description="Cuando una reserva tenga profesor asignado, aparecerá aquí."
            />
        );
    const t = coaches.reduce(
        (a, c) => ({
            classes: a.classes + c.classes,
            hours: a.hours + c.hours,
            students: a.students + c.students,
            revenue: a.revenue + c.revenue,
            owed: a.owed + c.owed,
        }),
        {
            classes: 0,
            hours: 0,
            students: 0,
            revenue: 0,
            owed: 0,
        },
    );
    const maxHours = Math.max(1, ...coaches.map((c) => c.hours));

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Clases" value={num(t.classes)} icon={GraduationCap} />
                <StatCard label="Horas de clase" value={num(t.hours)} icon={Clock} tone="ball" />
                <StatCard label="Ingreso generado" value={clp(t.revenue)} icon={Wallet} tone="success" />
                <StatCard
                    label="Por pagar a profesores"
                    value={clp(t.owed)}
                    icon={Receipt}
                    tone={t.owed > 0 ? 'warning' : 'muted'}
                    hint="Según la forma de pago de cada uno"
                />
            </div>
            <div className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-sm">
                        <thead>
                            <tr className="bg-muted/40 text-muted-foreground border-b text-left text-xs font-semibold tracking-wide uppercase">
                                <th className="px-5 py-3">Profesor</th>
                                <th className="px-3 py-3 text-right">Clases</th>
                                <th className="px-3 py-3">Horas</th>
                                <th className="px-3 py-3 text-right">Alumnos</th>
                                <th className="px-3 py-3 text-right">Ingreso</th>
                                <th className="px-5 py-3 text-right">Por pagar</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {coaches.map((c) => (
                                <tr key={c.coach_id} className="hover:bg-muted/30">
                                    <td className="px-5 py-3">
                                        <div className="flex items-center gap-3">
                                            <span className="bg-court flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white">
                                                {initials(c.name ?? '?')}
                                            </span>
                                            <span className="font-semibold">{c.name ?? 'Sin nombre'}</span>
                                        </div>
                                    </td>
                                    <td className="tabular px-3 py-3 text-right">{num(c.classes)}</td>
                                    <td className="px-3 py-3">
                                        <div className="flex items-center gap-2">
                                            <div className="bg-muted h-1.5 w-20 overflow-hidden rounded-full">
                                                <div className="bg-primary h-full rounded-full" style={{ width: `${(c.hours / maxHours) * 100}%` }} />
                                            </div>
                                            <span className="tabular">{num(c.hours)} h</span>
                                        </div>
                                    </td>
                                    <td className="tabular px-3 py-3 text-right">{num(c.students)}</td>
                                    <td className="tabular px-3 py-3 text-right font-medium">{clp(c.revenue)}</td>
                                    <td
                                        className={cn(
                                            'tabular px-5 py-3 text-right font-semibold',
                                            c.owed > 0 && 'text-amber-600 dark:text-amber-400',
                                        )}
                                    >
                                        {clp(c.owed)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="bg-muted/40 border-t font-semibold">
                                <td className="px-5 py-3">Total</td>
                                <td className="tabular px-3 py-3 text-right">{num(t.classes)}</td>
                                <td className="tabular px-3 py-3">{num(t.hours)} h</td>
                                <td className="tabular px-3 py-3 text-right">—</td>
                                <td className="tabular px-3 py-3 text-right">{clp(t.revenue)}</td>
                                <td className="tabular px-5 py-3 text-right">{clp(t.owed)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </div>
    );
}

/* ─── Jugadores ─────────────────────────────────────────────────────── */

function PlayersTab({ players }: { players: Players }) {
    const maxRes = Math.max(1, ...players.frequent.map((p) => p.reservations));
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatCard
                    label="Jugadores nuevos"
                    value={num(players.new_players)}
                    icon={UserPlus}
                    tone="success"
                    hint="Se unieron al club en el período"
                />
                <StatCard
                    label="Tasa de cancelación"
                    value={pct(players.cancellation_rate)}
                    icon={CalendarX}
                    tone={players.cancellation_rate > 15 ? 'warning' : 'muted'}
                    hint="Reservas canceladas sobre el total"
                />
                <StatCard
                    label="Inasistencias"
                    value={pct(players.no_show_rate)}
                    icon={UserMinus}
                    tone={players.no_show_rate > 5 ? 'danger' : 'muted'}
                    hint="Reservas donde no llegaron"
                />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <div className="bg-card rounded-2xl border p-5 shadow-xs">
                    <SectionTitle>Jugadores más frecuentes</SectionTitle>
                    {players.frequent.length === 0 ? (
                        <p className="text-muted-foreground text-sm">Sin reservas de jugadores registrados en el período.</p>
                    ) : (
                        <ol className="space-y-3">
                            {players.frequent.map((p, i) => (
                                <li key={i} className="flex items-center gap-3">
                                    <span
                                        className={cn(
                                            'tabular flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                                            i === 0
                                                ? 'bg-ball text-ball-foreground'
                                                : i < 3
                                                  ? 'bg-primary/10 text-primary'
                                                  : 'bg-muted text-muted-foreground',
                                        )}
                                    >
                                        {i + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-baseline justify-between gap-2 text-sm">
                                            <span className="truncate font-semibold">{p.name ?? 'Sin nombre'}</span>
                                            <span className="tabular text-muted-foreground shrink-0 text-xs">{clp(p.spent)}</span>
                                        </div>
                                        <div className="mt-1 flex items-center gap-2">
                                            <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                                                <div
                                                    className="bg-primary h-full rounded-full"
                                                    style={{ width: `${(p.reservations / maxRes) * 100}%` }}
                                                />
                                            </div>
                                            <span className="tabular w-16 shrink-0 text-right text-xs font-semibold">
                                                {p.reservations} {p.reservations === 1 ? 'reserva' : 'reservas'}
                                            </span>
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    )}
                </div>

                <div className="bg-card rounded-2xl border p-5 shadow-xs">
                    <SectionTitle>Jugadores que dejaron de venir</SectionTitle>
                    <p className="text-muted-foreground -mt-2 mb-4 text-xs">
                        Con 3 o más reservas históricas y ninguna en los últimos 30 días. Buen momento para escribirles.
                    </p>
                    {players.inactive.length === 0 ? (
                        <p className="text-muted-foreground text-sm">Ningún jugador habitual está inactivo.</p>
                    ) : (
                        <ul className="divide-y">
                            {players.inactive.map((p, i) => (
                                <li key={i} className="flex items-center gap-3 py-2.5">
                                    <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold">
                                        {initials(p.name ?? '?')}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-sm font-semibold">{p.name ?? 'Sin nombre'}</div>
                                        <div className="text-muted-foreground text-xs">Última reserva: {p.last_at}</div>
                                    </div>
                                    <span className="tabular bg-muted shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold">
                                        {p.reservations} en total
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
