import { Segmented } from '@/components/club-admin/common';
import { type CategoryOption, ExpenseDialog, type ExpenseRow } from '@/components/club-admin/expense-dialog';
import { type Monthly, MonthlyExpenses } from '@/components/club-admin/monthly-expenses';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { daysBetween, longDate, PeriodPicker } from '@/components/padel/period-picker';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AdminLayout, { useCan } from '@/layouts/admin-layout';
import { axis, bucketize, tooltipStyle, useSeries } from '@/lib/chart';
import { clp, clpShort, dateLabel, num, pct } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Sale, UserBrief } from '@/types';
import { Link, router } from '@inertiajs/react';
import {
    CopyPlus,
    FileText,
    HandCoins,
    Pencil,
    PiggyBank,
    Plus,
    Receipt,
    ShoppingBag,
    Trash2,
    TrendingDown,
    TrendingUp,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type Summary = {
    income: { total: number; by_concept: Record<string, number>; previous: number };
    expenses: {
        total: number;
        fixed: number;
        variable: number;
        count: number;
        previous: number;
        by_category: { value: string; category: string; kind: 'fixed' | 'variable'; amount: number; count: number }[];
    };
    profit: { amount: number; margin: number | null; previous: number };
    sales: {
        count: number;
        units: number;
        total: number;
        collected: number;
        on_account: number;
        with_player_rate: number | null;
        top_products: { concept: string; units: number; total: number }[];
        top_customers: { user: UserBrief; purchases: number; total: number; pending: number }[];
    };
    daily: { date: string; income: number; expenses: number }[];
    debtors: { user: UserBrief; balance: number; oldest: string | null; items: number }[];
    pending_total: number;
};

interface Props {
    from: string;
    to: string;
    summary: Summary;
    monthly: Monthly;
    expenses: ExpenseRow[];
    sales: (Sale & { voided?: boolean; void_reason?: string | null })[];
    categories: CategoryOption[];
    kinds: Option[];
    methods: Option[];
}

/** Variación contra el período anterior, como texto corto. */
function delta(now: number, before: number): string | undefined {
    if (!before) return undefined;
    const d = ((now - before) / Math.abs(before)) * 100;
    return `${d >= 0 ? '+' : ''}${pct(Math.round(d * 10) / 10)} vs. período anterior`;
}

export default function Finance({ from, to, summary, monthly, expenses, sales, categories, methods }: Props) {
    const can = useCan();
    const canManage = can('finance.manage');
    const [loading, setLoading] = useState(false);
    const [dialog, setDialog] = useState<{ expense: ExpenseRow | null } | null>(null);
    const [kind, setKind] = useState<'all' | 'fixed' | 'variable'>('all');
    const [category, setCategory] = useState<{ value: string; label: string } | null>(null);
    const [tab, setTab] = useState('gastos');
    const color = useSeries();
    const days = daysBetween(from, to);
    const { income, expenses: exp, profit, sales: sold } = summary;

    const chart = useMemo(
        () => bucketize(summary.daily, ['income', 'expenses'], (r) => dateLabel(r.date, { day: 'numeric', month: 'short' })),
        [summary.daily],
    );
    const shownExpenses = expenses.filter((e) => (kind === 'all' || e.kind.value === kind) && (!category || e.category.value === category.value));
    /** Baja a la lista de gastos, filtrada por categoría (null = todas). */
    const showExpenses = (cat: { value: string; label: string } | null) => {
        setKind('all');
        setCategory(cat);
        setTab('gastos');
        requestAnimationFrame(() => document.getElementById('gastos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };
    const openMonth = (ym: string, cat: { value: string; label: string } | null) => {
        const [y, m] = ym.split('-').map(Number);
        const hasta = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
        router.get(
            route('admin.finance.index'),
            { desde: `${ym}-01`, hasta },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onSuccess: () => showExpenses(cat),
                onFinish: () => setLoading(false),
            },
        );
    };
    const maxCategory = Math.max(1, ...exp.by_category.map((c) => c.amount));
    const month = to.slice(0, 7);
    const monthName = dateLabel(to, { month: 'long' });

    return (
        <AdminLayout title="Finanzas">
            <PageHeader
                eyebrow="Finanzas"
                title="¿Cuánto está quedando?"
                description={
                    <>
                        Del {longDate(from)} al {longDate(to)} · {days} {days === 1 ? 'día' : 'días'}
                    </>
                }
                actions={
                    <>
                        <Button variant="outline" asChild>
                            <Link href={route('admin.finance.statement', { desde: from, hasta: to })}>
                                <FileText /> Resumen financiero
                            </Link>
                        </Button>
                        {canManage && (
                            <>
                                <ConfirmAction
                                    variant="outline"
                                    title={`Copiar gastos fijos a ${monthName}`}
                                    description="Se copian los gastos fijos del mes anterior (internet, arriendo, sueldos…) con el mismo monto y día. Los que ya estén cargados este mes no se repiten. Después puedes ajustar los montos."
                                    href={route('admin.finance.expenses.copy')}
                                    data={{ month }}
                                    confirmLabel="Copiar"
                                >
                                    <CopyPlus /> Copiar fijos del mes anterior
                                </ConfirmAction>
                                <Button onClick={() => setDialog({ expense: null })}>
                                    <Plus /> Registrar gasto
                                </Button>
                            </>
                        )}
                    </>
                }
            />

            <div className="mt-6">
                <PeriodPicker from={from} to={to} routeName="admin.finance.index" onLoading={setLoading} />
            </div>

            <div className={cn('transition-opacity', loading && 'pointer-events-none opacity-60')}>
                {/* Cifras principales */}
                <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <Link
                        href={route('admin.finance.statement', { desde: from, hasta: to })}
                        title="Ver el detalle"
                        className="focus-visible:ring-ring min-w-0 rounded-2xl text-left focus-visible:ring-2 focus-visible:outline-none"
                    >
                        <StatCard
                            label="Ingresos"
                            className="hover:border-primary/50 h-full transition"
                            value={clp(income.total)}
                            icon={TrendingUp}
                            tone="success"
                            hint={delta(income.total, income.previous) ?? 'Todo lo cobrado en el período'}
                        />
                    </Link>
                    <button
                        type="button"
                        onClick={() => showExpenses(null)}
                        title="Ver el detalle"
                        className="focus-visible:ring-ring min-w-0 rounded-2xl text-left focus-visible:ring-2 focus-visible:outline-none"
                    >
                        <StatCard
                            label="Gastos"
                            className="hover:border-primary/50 h-full transition"
                            value={clp(exp.total)}
                            icon={TrendingDown}
                            tone="danger"
                            hint={
                                <>
                                    Fijos {clp(exp.fixed)} · Variables {clp(exp.variable)}
                                </>
                            }
                        />
                    </button>
                    <StatCard
                        label="Ganancia"
                        value={clp(profit.amount)}
                        icon={PiggyBank}
                        tone={profit.amount >= 0 ? 'ball' : 'danger'}
                        hint={profit.margin !== null ? `Margen ${pct(profit.margin)} de lo cobrado` : 'Sin ingresos en el período'}
                        className={cn(profit.amount < 0 && 'border-rose-300 dark:border-rose-500/40')}
                    />
                    <StatCard
                        label="Ventas de mesón"
                        value={clp(sold.total)}
                        icon={ShoppingBag}
                        hint={
                            <>
                                {num(sold.count)} ventas{sold.on_account > 0 && <> · {clp(sold.on_account)} por cobrar</>}
                            </>
                        }
                    />
                </div>

                {/* Ingresos vs. gastos */}
                <div className="bg-card mt-6 rounded-2xl border p-5">
                    <SectionTitle>Ingresos y gastos en el tiempo</SectionTitle>
                    {income.total === 0 && exp.total === 0 ? (
                        <EmptyState icon={Wallet} title="Sin movimientos en el período" className="border-none" />
                    ) : (
                        <div className="h-72">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chart} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barGap={2}>
                                    <CartesianGrid vertical={false} stroke="var(--border)" />
                                    <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={16} />
                                    <YAxis {...axis} tickFormatter={(v) => clpShort(Number(v))} width={56} />
                                    <Tooltip {...tooltipStyle} formatter={(v) => clp(Number(v))} />
                                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                                    <Bar dataKey="income" name="Ingresos" fill={color(0)} radius={[4, 4, 0, 0]} maxBarSize={28} />
                                    <Bar dataKey="expenses" name="Gastos" fill={color(1)} radius={[4, 4, 0, 0]} maxBarSize={28} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>

                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                    {/* Gastos por categoría */}
                    <div className="bg-card rounded-2xl border p-5">
                        <SectionTitle>Gastos por categoría</SectionTitle>
                        <div className="bg-muted mb-4 flex h-2.5 overflow-hidden rounded-full">
                            {exp.total > 0 && (
                                <>
                                    <div
                                        className="bg-sky-600"
                                        style={{ width: `${(exp.fixed / exp.total) * 100}%` }}
                                        title={`Fijos ${clp(exp.fixed)}`}
                                    />
                                    <div
                                        className="bg-amber-500"
                                        style={{ width: `${(exp.variable / exp.total) * 100}%` }}
                                        title={`Variables ${clp(exp.variable)}`}
                                    />
                                </>
                            )}
                        </div>
                        <div className="text-muted-foreground mb-4 flex gap-4 text-xs">
                            <span className="flex items-center gap-1.5">
                                <span className="size-2.5 rounded-full bg-sky-600" /> Fijos {clp(exp.fixed)}
                            </span>
                            <span className="flex items-center gap-1.5">
                                <span className="size-2.5 rounded-full bg-amber-500" /> Variables {clp(exp.variable)}
                            </span>
                        </div>
                        {exp.by_category.length === 0 ? (
                            <p className="text-muted-foreground text-sm">No hay gastos registrados en el período.</p>
                        ) : (
                            <ul className="space-y-3">
                                {exp.by_category.map((c) => (
                                    <li key={c.value}>
                                        <button
                                            type="button"
                                            onClick={() => showExpenses({ value: c.value, label: c.category })}
                                            title={`Ver los gastos de ${c.category}`}
                                            className="hover:bg-accent -mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1 text-left transition"
                                        >
                                            <div className="flex items-baseline justify-between gap-2 text-sm">
                                                <span className="font-medium">
                                                    {c.category}{' '}
                                                    <span className="text-muted-foreground text-xs">
                                                        · {c.kind === 'fixed' ? 'fijo' : 'variable'}
                                                    </span>
                                                </span>
                                                <span className="tabular font-semibold">{clp(c.amount)}</span>
                                            </div>
                                            <div className="bg-muted mt-1 h-1.5 rounded-full">
                                                <div
                                                    className={cn('h-full rounded-full', c.kind === 'fixed' ? 'bg-sky-600' : 'bg-amber-500')}
                                                    style={{ width: `${(c.amount / maxCategory) * 100}%` }}
                                                />
                                            </div>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {/* Ingresos por concepto y resultado */}
                    <div className="bg-card rounded-2xl border p-5">
                        <SectionTitle>Resultado del período</SectionTitle>
                        <dl className="divide-y text-sm">
                            {Object.entries(income.by_concept).map(([concept, amount]) => (
                                <div key={concept} className="flex justify-between py-2">
                                    <dt className="text-muted-foreground">{concept === 'Mesón' ? 'Ventas de mesón' : concept}</dt>
                                    <dd className="tabular">{clp(amount)}</dd>
                                </div>
                            ))}
                            <div className="flex justify-between py-2 font-semibold">
                                <dt>Total ingresos</dt>
                                <dd className="tabular text-emerald-600">{clp(income.total)}</dd>
                            </div>
                            <div className="flex justify-between py-2">
                                <dt className="text-muted-foreground">Gastos fijos</dt>
                                <dd className="tabular">−{clp(exp.fixed)}</dd>
                            </div>
                            <div className="flex justify-between py-2">
                                <dt className="text-muted-foreground">Gastos variables</dt>
                                <dd className="tabular">−{clp(exp.variable)}</dd>
                            </div>
                            <div className="flex justify-between py-3 text-base font-bold">
                                <dt>Ganancia</dt>
                                <dd className={cn('tabular', profit.amount >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{clp(profit.amount)}</dd>
                            </div>
                        </dl>
                        {summary.pending_total > 0 && (
                            <p className="mt-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                                Además hay {clp(summary.pending_total)} por cobrar a la fecha (reservas, también de invitados, torneos y consumos; no
                                solo de este período). Se suman a los ingresos cuando se pagan.
                            </p>
                        )}
                    </div>
                </div>

                <MonthlyExpenses data={monthly} onOpen={openMonth} />

                <Tabs id="gastos" value={tab} onValueChange={setTab} className="mt-6 scroll-mt-20">
                    <TabsList className="h-11">
                        <TabsTrigger value="gastos" className="px-4">
                            <Receipt /> Gastos
                        </TabsTrigger>
                        <TabsTrigger value="ventas" className="px-4">
                            <ShoppingBag /> Ventas
                        </TabsTrigger>
                        <TabsTrigger value="jugadores" className="px-4">
                            <Users /> Consumo y deudas
                        </TabsTrigger>
                    </TabsList>

                    {/* Gastos */}
                    <TabsContent value="gastos" className="bg-card mt-4 rounded-2xl border">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
                            <Segmented
                                value={kind}
                                onChange={setKind}
                                options={[
                                    { value: 'all', label: `Todos (${expenses.length})` },
                                    { value: 'fixed', label: 'Fijos' },
                                    { value: 'variable', label: 'Variables' },
                                ]}
                            />
                            {category && (
                                <button
                                    type="button"
                                    onClick={() => setCategory(null)}
                                    className="border-primary text-primary hover:bg-accent flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                                    title="Quitar el filtro"
                                >
                                    {category.label} <X className="size-3.5" />
                                </button>
                            )}
                            <span className="text-muted-foreground text-sm">
                                Total mostrado{' '}
                                <strong className="tabular text-foreground">{clp(shownExpenses.reduce((a, e) => a + e.amount, 0))}</strong>
                            </span>
                        </div>
                        {shownExpenses.length === 0 ? (
                            <EmptyState
                                icon={Receipt}
                                title="Sin gastos"
                                description="Registra los gastos del club para ver cuánto está quedando."
                                className="m-5"
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="text-muted-foreground text-left text-xs uppercase">
                                        <tr className="border-b">
                                            <th className="py-2.5 pl-5 font-semibold">Fecha</th>
                                            <th className="py-2.5 font-semibold">Gasto</th>
                                            <th className="py-2.5 font-semibold">Tipo</th>
                                            <th className="py-2.5 font-semibold">Pago</th>
                                            <th className="py-2.5 text-right font-semibold">Monto</th>
                                            <th className="py-2.5 pr-5" />
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {shownExpenses.map((e) => (
                                            <tr key={e.id} className="hover:bg-muted/40">
                                                <td className="text-muted-foreground py-2.5 pl-5 whitespace-nowrap">
                                                    {dateLabel(e.spent_on, { day: 'numeric', month: 'short' })}
                                                </td>
                                                <td className="py-2.5">
                                                    <div className="font-medium">{e.description}</div>
                                                    <div className="text-muted-foreground text-xs">
                                                        {e.category.label}
                                                        {e.created_by && ` · ${e.created_by}`}
                                                    </div>
                                                </td>
                                                <td className="py-2.5">
                                                    <EnumBadge value={e.kind} />
                                                </td>
                                                <td className="text-muted-foreground py-2.5">
                                                    {e.method.label}
                                                    {e.from_cash && ' (caja)'}
                                                </td>
                                                <td className="tabular py-2.5 text-right font-semibold">{clp(e.amount)}</td>
                                                <td className="py-2.5 pr-5 text-right whitespace-nowrap">
                                                    {!e.is_settlement && canManage && (
                                                        <>
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-8"
                                                                title="Editar"
                                                                onClick={() => setDialog({ expense: e })}
                                                            >
                                                                <Pencil className="size-4" />
                                                            </Button>
                                                            <ConfirmAction
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-8 text-rose-600"
                                                                title="Eliminar gasto"
                                                                description={`${e.description} por ${clp(e.amount)}. Queda registrado en la auditoría.`}
                                                                href={route('admin.finance.expenses.destroy', e.id)}
                                                                method="delete"
                                                                confirmLabel="Eliminar"
                                                                destructive
                                                            >
                                                                <Trash2 className="size-4" />
                                                            </ConfirmAction>
                                                        </>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </TabsContent>

                    {/* Ventas */}
                    <TabsContent value="ventas" className="mt-4 grid gap-6 lg:grid-cols-3">
                        <div className="bg-card rounded-2xl border lg:col-span-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3 text-sm">
                                <span className="font-bold">Ventas del período</span>
                                {sold.with_player_rate !== null && (
                                    <span className={cn('text-xs font-medium', sold.with_player_rate >= 80 ? 'text-emerald-600' : 'text-amber-600')}>
                                        {pct(sold.with_player_rate)} asociadas a un jugador
                                    </span>
                                )}
                            </div>
                            {sales.length === 0 ? (
                                <EmptyState icon={ShoppingBag} title="Sin ventas en el período" className="m-5" />
                            ) : (
                                <ul className="max-h-[32rem] divide-y overflow-y-auto">
                                    {sales.map((s) => (
                                        <li
                                            key={s.id}
                                            className={cn('flex items-center gap-3 px-5 py-2.5 text-sm', s.voided && 'text-muted-foreground')}
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className={cn('truncate font-medium', s.voided && 'line-through')}>
                                                    {s.quantity > 1 && `${s.quantity} × `}
                                                    {s.concept}
                                                </div>
                                                <div className="text-muted-foreground truncate text-xs">
                                                    {s.sold_at} ·{' '}
                                                    {s.user ? (
                                                        <Link href={route('admin.members.show', s.user.id)} className="hover:underline">
                                                            {s.customer}
                                                        </Link>
                                                    ) : (
                                                        <span className="italic">{s.customer}</span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <div className={cn('tabular font-semibold', s.voided && 'line-through')}>{clp(s.total)}</div>
                                                {s.voided ? (
                                                    <div className="text-[11px] font-semibold" title={s.void_reason ?? undefined}>
                                                        Anulada
                                                    </div>
                                                ) : (
                                                    s.balance > 0 && (
                                                        <div className="text-[11px] font-semibold text-amber-600">Debe {clp(s.balance)}</div>
                                                    )
                                                )}
                                            </div>
                                            {!s.voided && can('payments.refund') && (
                                                <ConfirmAction
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 px-2 text-xs text-rose-600"
                                                    title={`¿Anular la venta de ${s.concept}?`}
                                                    description="Se reembolsa lo pagado, deja de ser deuda y las unidades vuelven al stock. Queda en la auditoría."
                                                    href={route('admin.sales.void', s.id)}
                                                    reasonLabel="Motivo de la anulación"
                                                    reasonRequired
                                                    confirmLabel="Anular venta"
                                                    destructive
                                                >
                                                    Anular
                                                </ConfirmAction>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <div className="bg-card rounded-2xl border p-5">
                            <SectionTitle>Lo más vendido</SectionTitle>
                            {sold.top_products.length === 0 ? (
                                <p className="text-muted-foreground text-sm">Sin ventas.</p>
                            ) : (
                                <ul className="space-y-2.5 text-sm">
                                    {sold.top_products.map((p) => (
                                        <li key={p.concept} className="flex justify-between gap-2">
                                            <span className="truncate">
                                                {p.concept} <span className="text-muted-foreground text-xs">× {num(p.units)}</span>
                                            </span>
                                            <span className="tabular font-semibold">{clp(p.total)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </TabsContent>

                    {/* Consumo y deudas */}
                    <TabsContent value="jugadores" className="mt-4 grid gap-6 lg:grid-cols-2">
                        <div className="bg-card rounded-2xl border">
                            <div className="border-b px-5 py-3">
                                <div className="font-bold">Quién consume más</div>
                                <div className="text-muted-foreground text-xs">Ventas de mesón del período asociadas a un jugador</div>
                            </div>
                            {sold.top_customers.length === 0 ? (
                                <p className="text-muted-foreground px-5 py-4 text-sm">Ninguna venta del período tiene jugador asociado.</p>
                            ) : (
                                <ol className="divide-y">
                                    {sold.top_customers.map((c, i) => (
                                        <li key={c.user.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                                            <span className="font-display text-muted-foreground w-5 text-center font-bold">{i + 1}</span>
                                            <Link
                                                href={route('admin.members.show', c.user.id)}
                                                className="min-w-0 flex-1 truncate font-medium hover:underline"
                                            >
                                                {c.user.name}
                                            </Link>
                                            <span className="text-muted-foreground text-xs">{num(c.purchases)} compras</span>
                                            <span className="tabular w-24 text-right font-semibold">{clp(c.total)}</span>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </div>
                        <div className="bg-card rounded-2xl border">
                            <div className="flex items-center justify-between border-b px-5 py-3">
                                <div>
                                    <div className="font-bold">Quién debe</div>
                                    <div className="text-muted-foreground text-xs">
                                        Saldo pendiente a hoy (reservas, también de invitados, torneos y consumos)
                                    </div>
                                </div>
                                <span className="tabular font-display text-lg font-bold text-amber-600">{clp(summary.pending_total)}</span>
                            </div>
                            {summary.debtors.length === 0 ? (
                                <EmptyState icon={HandCoins} title="Nadie debe" description="Todos los jugadores están al día." className="m-5" />
                            ) : (
                                <ul className="divide-y">
                                    {summary.debtors.map((d) => (
                                        <li key={d.user.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                                            <Link
                                                href={route('admin.members.show', d.user.id)}
                                                className="min-w-0 flex-1 truncate font-medium hover:underline"
                                            >
                                                {d.user.name}
                                            </Link>
                                            <span className="text-muted-foreground text-xs">desde {d.oldest}</span>
                                            <span className="tabular w-24 text-right font-semibold text-amber-600">{clp(d.balance)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </TabsContent>
                </Tabs>
            </div>

            <ExpenseDialog
                open={!!dialog}
                onOpenChange={(v) => !v && setDialog(null)}
                categories={categories}
                methods={methods}
                expense={dialog?.expense}
                storeRoute={route('admin.finance.expenses.store')}
                updateRoute={dialog?.expense ? route('admin.finance.expenses.update', dialog.expense.id) : undefined}
                description="Los gastos fijos se repiten cada mes; los variables cambian según el uso del club."
            />
        </AdminLayout>
    );
}
