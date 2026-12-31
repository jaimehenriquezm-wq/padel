import { Segmented } from '@/components/club-admin/common';
import { EmptyState } from '@/components/padel/empty-state';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { daysBetween, longDate, PeriodPicker } from '@/components/padel/period-picker';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import AdminLayout from '@/layouts/admin-layout';
import { clp, dateLabel, num, pct } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Download, Lightbulb, Percent, PiggyBank, Printer, Wallet, X } from 'lucide-react';
import { useState } from 'react';

type Group = { name: string; amount: number; count: number };
type Movement = {
    id: string;
    type: 'in' | 'out';
    date: string;
    time: string | null;
    group: string;
    detail: string;
    person: string | null;
    by: string | null;
    method: string;
    amount: number;
};
type Statement = {
    in: number;
    out: number;
    net: number;
    margin: number | null;
    in_groups: Group[];
    out_groups: Group[];
    methods: { name: string; in: number; out: number; net: number }[];
    evolution: { key: string; in: number; out: number; net: number; balance: number }[];
    by_month: boolean;
    /** Gastos habituales (arriendo, sueldos, luz…) sin nada registrado en el período. */
    missing_expenses: string[];
    pending: number;
    movements: Movement[];
};

/** Filtro del detalle: se arma al tocar cualquiera de los montos generales. */
type Filter = { type?: 'in' | 'out'; group?: string; method?: string; period?: string; label?: string };
/** Filas del detalle que se dibujan de una vez. */
const PAGE = 200;

const signed = (n: number) => (n < 0 ? `−${clp(-n)}` : clp(n));
const tone = (n: number) => (n < 0 ? 'text-rose-600' : 'text-emerald-600');

/** Resumen financiero entre dos fechas: cuánto entró, cuánto salió, cuánto queda y la rentabilidad, con cada movimiento. */
export default function FinanceStatement({
    from,
    to,
    statement: s,
    movements_count,
}: {
    from: string;
    to: string;
    statement: Statement;
    movements_count: number;
}) {
    const [loading, setLoading] = useState(false);
    const [filter, setFilter] = useState<Filter>({});
    const [limit, setLimit] = useState(PAGE);
    const days = daysBetween(from, to);
    const shown = s.movements.filter(
        (m) =>
            (!filter.type || m.type === filter.type) &&
            (!filter.group || m.group === filter.group) &&
            (!filter.method || m.method === filter.method) &&
            (!filter.period || m.date.startsWith(filter.period)),
    );
    const shownNet = shown.reduce((t, m) => t + (m.type === 'in' ? m.amount : -m.amount), 0);
    const apply = (f: Filter) => {
        setFilter(f);
        setLimit(PAGE);
    };
    /** Muestra los movimientos que componen un monto y baja hasta ellos. */
    const open = (f: Filter) => {
        apply(f);
        requestAnimationFrame(() => document.getElementById('detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };
    const onLoading = (v: boolean) => {
        setLoading(v);
        if (v) apply({});
    };
    const period = (key: string) =>
        s.by_month
            ? dateLabel(`${key}-01`, { month: 'long', year: 'numeric' })
            : dateLabel(key, { weekday: 'short', day: 'numeric', month: 'short' });

    return (
        <AdminLayout title="Resumen financiero">
            <PageHeader
                eyebrow="Finanzas"
                title="Resumen financiero"
                description={
                    <>
                        Del {longDate(from)} al {longDate(to)} · {days} {days === 1 ? 'día' : 'días'}
                    </>
                }
                actions={
                    <div className="flex flex-wrap gap-2 print:hidden">
                        <Button variant="ghost" asChild>
                            <Link href={route('admin.finance.index', { desde: from, hasta: to })}>
                                <ArrowLeft /> Finanzas
                            </Link>
                        </Button>
                        <Button variant="outline" onClick={() => window.print()}>
                            <Printer /> Imprimir o PDF
                        </Button>
                        <Button variant="outline" asChild>
                            <a href={route('admin.finance.statement.export', { desde: from, hasta: to })}>
                                <Download /> Descargar Excel (CSV)
                            </a>
                        </Button>
                    </div>
                }
            />

            <div className="mt-6 print:hidden">
                <PeriodPicker from={from} to={to} routeName="admin.finance.statement" onLoading={onLoading} />
            </div>

            <div className={cn('transition-opacity', loading && 'pointer-events-none opacity-60')}>
                <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <CardButton onClick={() => open({ type: 'in' })}>
                        <StatCard
                            label="Entró"
                            value={clp(s.in)}
                            className="hover:border-primary/50 h-full transition"
                            icon={ArrowUpRight}
                            tone="success"
                            hint="Todo lo que se cobró"
                        />
                    </CardButton>
                    <CardButton onClick={() => open({ type: 'out' })}>
                        <StatCard
                            label="Salió"
                            value={clp(s.out)}
                            className="hover:border-primary/50 h-full transition"
                            icon={ArrowDownRight}
                            tone="danger"
                            hint="Todos los gastos registrados"
                        />
                    </CardButton>
                    <CardButton onClick={() => open({})}>
                        <StatCard
                            label="Queda"
                            value={signed(s.net)}
                            className="hover:border-primary/50 h-full transition"
                            icon={PiggyBank}
                            tone={s.net < 0 ? 'danger' : 'ball'}
                            hint="Entró menos salió"
                        />
                    </CardButton>
                    <StatCard
                        label="Rentabilidad"
                        value={s.margin === null ? '—' : pct(s.margin)}
                        icon={Percent}
                        tone={s.net < 0 ? 'danger' : 'primary'}
                        hint={
                            s.margin === null
                                ? 'Sin ingresos en el período'
                                : s.net < 0
                                  ? 'Salió más de lo que entró'
                                  : `De cada $1.000 que entran, quedan ${clp(Math.round(s.margin * 10))}`
                        }
                    />
                </div>
                <div className="mt-3 flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm">
                    <Lightbulb className="mt-0.5 size-5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <div>
                        <p className="font-semibold">Mientras más completos estén los gastos, más real es este resultado.</p>
                        <p className="text-muted-foreground mt-0.5">
                            {s.missing_expenses.length > 0 ? (
                                <>
                                    En estas fechas no hay nada registrado en{' '}
                                    <strong className="text-foreground">{s.missing_expenses.join(', ')}</strong>. Si el club tuvo esos gastos,
                                    regístralos: sin ellos, la rentabilidad se ve más alta de lo que es.
                                </>
                            ) : (
                                'Revisa que estén todos los gastos de estas fechas: pago al personal, cuentas, compras y pagos a profesores.'
                            )}{' '}
                            <Link
                                href={route('admin.finance.index', { desde: from, hasta: to })}
                                className="text-primary font-semibold hover:underline print:hidden"
                            >
                                Ir a registrar gastos
                            </Link>
                        </p>
                    </div>
                </div>
                {s.pending > 0 && (
                    <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                        Además quedan {clp(s.pending)} por cobrar de este período. No están sumados en lo que entró.
                    </p>
                )}

                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                    <Groups
                        title="De dónde entró"
                        groups={s.in_groups}
                        total={s.in}
                        bar="bg-emerald-500"
                        empty="No hubo cobros en el período."
                        onOpen={(g) => open({ type: 'in', group: g, label: groupName(g) })}
                    />
                    <Groups
                        title="En qué se fue"
                        groups={s.out_groups}
                        total={s.out}
                        bar="bg-rose-500"
                        empty="No hay gastos registrados en el período."
                        onOpen={(g) => open({ type: 'out', group: g, label: g })}
                    />
                </div>

                {s.evolution.length === 0 ? (
                    <EmptyState icon={Wallet} title="Sin movimientos en el período" className="mt-6" />
                ) : (
                    <>
                        <div className="mt-6 grid items-start gap-6 lg:grid-cols-5">
                            <div className="bg-card rounded-2xl border p-5 lg:col-span-3">
                                <SectionTitle>{s.by_month ? 'Mes a mes' : 'Día a día'}</SectionTitle>
                                <div className="max-h-[28rem] overflow-auto print:max-h-none">
                                    <table className="tabular w-full text-sm">
                                        <thead className="bg-card text-muted-foreground sticky top-0 text-xs">
                                            <tr className="border-b text-right">
                                                <th className="py-2 text-left font-semibold">{s.by_month ? 'Mes' : 'Día'}</th>
                                                <th className="py-2 pl-3 font-semibold">Entró</th>
                                                <th className="py-2 pl-3 font-semibold">Salió</th>
                                                <th className="py-2 pl-3 font-semibold">Acumulado</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {s.evolution.map((d) => (
                                                <tr key={d.key} className="text-right whitespace-nowrap">
                                                    <td className="py-1.5 text-left first-letter:uppercase">{period(d.key)}</td>
                                                    <td className="py-1.5 pl-3">
                                                        <Amount
                                                            value={d.in}
                                                            onClick={() => open({ type: 'in', period: d.key, label: period(d.key) })}
                                                        />
                                                    </td>
                                                    <td className="py-1.5 pl-3">
                                                        <Amount
                                                            value={d.out}
                                                            onClick={() => open({ type: 'out', period: d.key, label: period(d.key) })}
                                                        />
                                                    </td>
                                                    <td className={cn('py-1.5 pl-3 font-semibold', tone(d.balance))}>{signed(d.balance)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            <div className="bg-card rounded-2xl border p-5 lg:col-span-2">
                                <SectionTitle>Por medio de pago</SectionTitle>
                                <table className="tabular w-full text-sm">
                                    <thead className="text-muted-foreground text-xs">
                                        <tr className="border-b text-right">
                                            <th className="py-2 text-left font-semibold">Medio</th>
                                            <th className="py-2 pl-3 font-semibold">Entró</th>
                                            <th className="py-2 pl-3 font-semibold">Salió</th>
                                            <th className="py-2 pl-3 font-semibold">Queda</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {s.methods.map((m) => (
                                            <tr key={m.name} className="text-right">
                                                <td className="py-1.5 text-left">{m.name}</td>
                                                <td className="py-1.5 pl-3">
                                                    <Amount value={m.in} onClick={() => open({ type: 'in', method: m.name, label: m.name })} />
                                                </td>
                                                <td className="py-1.5 pl-3">
                                                    <Amount value={m.out} onClick={() => open({ type: 'out', method: m.name, label: m.name })} />
                                                </td>
                                                <td className={cn('py-1.5 pl-3 font-semibold', tone(m.net))}>{signed(m.net)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <p className="text-muted-foreground mt-3 text-xs">
                                    Considera solo los movimientos de estas fechas; no incluye el dinero que ya había antes.
                                </p>
                            </div>
                        </div>

                        <div id="detalle" className="bg-card mt-6 scroll-mt-20 rounded-2xl border">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
                                <h2 className="font-bold">Detalle de movimientos</h2>
                                <div className="flex flex-wrap items-center gap-3">
                                    {filter.label && (
                                        <button
                                            type="button"
                                            onClick={() => apply({})}
                                            title="Quitar el filtro"
                                            className="border-primary text-primary hover:bg-accent flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                                        >
                                            {filter.label} <X className="size-3.5" />
                                        </button>
                                    )}
                                    <span className="text-muted-foreground text-sm">
                                        {num(shown.length)} {shown.length === 1 ? 'movimiento' : 'movimientos'} ·{' '}
                                        <strong className={cn('tabular', tone(shownNet))}>{signed(shownNet)}</strong>
                                    </span>
                                    <div className="print:hidden">
                                        <Segmented
                                            value={filter.type ?? 'all'}
                                            onChange={(v) => apply({ ...filter, type: v === 'all' ? undefined : v })}
                                            options={[
                                                { value: 'all', label: `Todos (${num(movements_count)})` },
                                                { value: 'in', label: 'Entradas' },
                                                { value: 'out', label: 'Salidas' },
                                            ]}
                                        />
                                    </div>
                                </div>
                            </div>
                            {movements_count > s.movements.length && (
                                <p className="text-muted-foreground border-b px-5 py-2 text-xs">
                                    Se muestran los {num(s.movements.length)} más recientes. El Excel trae los {num(movements_count)}.
                                </p>
                            )}
                            {shown.length === 0 ? (
                                <p className="text-muted-foreground px-5 py-6 text-sm">No hay movimientos para mostrar.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="text-muted-foreground text-left text-xs uppercase">
                                            <tr className="border-b">
                                                <th className="py-2.5 pl-5 font-semibold">Fecha</th>
                                                <th className="py-2.5 pl-3 font-semibold">Detalle</th>
                                                <th className="py-2.5 pl-3 font-semibold">Medio</th>
                                                <th className="py-2.5 pr-5 pl-3 text-right font-semibold">Monto</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {shown.slice(0, limit).map((m) => (
                                                <tr key={m.id}>
                                                    <td className="text-muted-foreground tabular py-2 pl-5 whitespace-nowrap">
                                                        {dateLabel(m.date, { day: 'numeric', month: 'short' })}
                                                        {m.time && <span className="block text-xs">{m.time}</span>}
                                                    </td>
                                                    <td className="py-2 pl-3">
                                                        <div className="font-medium">{m.detail}</div>
                                                        <div className="text-muted-foreground text-xs">
                                                            {[m.group, m.person && `pagó ${m.person}`, m.by && `registró ${m.by}`]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </div>
                                                    </td>
                                                    <td className="text-muted-foreground py-2 pl-3">{m.method}</td>
                                                    <td
                                                        className={cn(
                                                            'tabular py-2 pr-5 pl-3 text-right font-semibold whitespace-nowrap',
                                                            tone(m.type === 'in' ? 1 : -1),
                                                        )}
                                                    >
                                                        {m.type === 'in' ? '+' : '−'}
                                                        {clp(m.amount)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            {shown.length > limit && (
                                <div className="flex justify-center gap-2 border-t p-3 print:hidden">
                                    <Button variant="outline" size="sm" onClick={() => setLimit(shown.length)}>
                                        Ver los {num(shown.length)}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </AdminLayout>
    );
}

const groupName = (name: string) => (name === 'Mesón' ? 'Ventas de mesón' : name);

/** Hace que una tarjeta de cifra abra su detalle. */
function CardButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            title="Ver el detalle"
            className="focus-visible:ring-ring min-w-0 rounded-2xl text-left focus-visible:ring-2 focus-visible:outline-none"
        >
            {children}
        </button>
    );
}

function Amount({ value, onClick }: { value: number; onClick: () => void }) {
    if (!value) return <>—</>;
    return (
        <button type="button" onClick={onClick} title="Ver el detalle" className="hover:text-primary underline-offset-2 hover:underline">
            {clp(value)}
        </button>
    );
}

function Groups({
    title,
    groups,
    total,
    bar,
    empty,
    onOpen,
}: {
    title: string;
    groups: Group[];
    total: number;
    bar: string;
    empty: string;
    onOpen: (group: string) => void;
}) {
    return (
        <div className="bg-card rounded-2xl border p-5">
            <SectionTitle action={<span className="tabular font-bold">{clp(total)}</span>}>{title}</SectionTitle>
            {groups.length === 0 ? (
                <p className="text-muted-foreground text-sm">{empty}</p>
            ) : (
                <ul className="space-y-3">
                    {groups.map((g) => {
                        const share = total > 0 ? (g.amount / total) * 100 : 0;
                        return (
                            <li key={g.name}>
                                <button
                                    type="button"
                                    onClick={() => onOpen(g.name)}
                                    title="Ver el detalle"
                                    className="hover:bg-accent -mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1 text-left transition"
                                >
                                    <div className="flex items-baseline justify-between gap-2 text-sm">
                                        <span className="font-medium">
                                            {groupName(g.name)} <span className="text-muted-foreground text-xs">· {pct(Math.round(share))}</span>
                                        </span>
                                        <span className="tabular font-semibold">{clp(g.amount)}</span>
                                    </div>
                                    <div className="bg-muted mt-1 h-1.5 rounded-full">
                                        <div className={cn('h-full rounded-full', bar)} style={{ width: `${share}%` }} />
                                    </div>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
