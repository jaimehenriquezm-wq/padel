import { ExpensesDetailDialog } from '@/components/cash/expenses-detail-dialog';
import { MethodDetailDialog, SUMMARY } from '@/components/cash/method-detail-dialog';
import { type CategoryOption, ExpenseDialog } from '@/components/club-admin/expense-dialog';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { StatCard } from '@/components/padel/stat-card';
import { MethodPicker } from '@/components/reservations/method-picker';
import { NoRegisterWarning } from '@/components/reservations/reservation-sheet';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout, { useCan, useRoles } from '@/layouts/admin-layout';
import { addDaysIso, clp, initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Payment, SharedData, UserBrief } from '@/types';
import { Link, router, useForm } from '@inertiajs/react';
import {
    ArrowDownRight,
    ArrowUpRight,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    HandCoins,
    ListChecks,
    Loader2,
    Lock,
    LockOpen,
    Plus,
    Receipt,
    ShoppingBag,
    Trash2,
    Undo2,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';

type Pending = { collected_cash: number; cash_expenses: number; handed: number; unconfirmed: number; pending: number };
type SummaryRow = Pending & { user: { id: number; name: string } };

interface Props {
    date: string;
    date_label: string;
    /** Jornada en curso (con cierre de madrugada, a la 1:00 aún es «ayer»). */
    today: string;
    backdate_days: number;
    register: { id: number; opened_at: string; opened_by: string | null; opening_amount: number; expected: Record<string, number> } | null;
    registers: {
        id: number;
        opened_at: string;
        closed_at: string;
        opened_by: string | null;
        closed_by: string | null;
        expected: Record<string, number> | null;
        counted: Record<string, number> | null;
        difference: number | null;
        notes: string | null;
    }[];
    /** `sale_id`: el pago es de una venta de mesón (reembolsarlo la anula); `online`: pago en línea (se reembolsa en Flow). */
    payments: (Payment & { sale_id: number | null; sale_voided: boolean; online: boolean })[];
    /** Cobros de hoy sin caja abierta: se sumarán a la caja cuando se abra (null si hay caja abierta). */
    orphans: { count: number; amount: number } | null;
    expenses: { id: number; category: string; description: string; amount: number; method: string; created_by: string | null }[];
    totals: { income: number; expenses: number; by_method: Record<string, { label: string; amount: number }> };
    my_pending: Pending;
    handovers_summary: SummaryRow[];
    handovers: {
        id: number;
        from: string | null;
        to: string | null;
        amount: number;
        method: string;
        handed_at: string;
        confirmed: boolean;
        confirmed_by: string | null;
        notes: string | null;
    }[];
    owners: { id: number; name: string }[];
    debtors: { user: UserBrief; balance: number; oldest: string | null; items: number }[];
    expense_categories: CategoryOption[];
    methods: Option[];
    products: SaleProduct[];
    can_confirm: boolean;
    can: { register: boolean; refund: boolean; sale: boolean; expense: boolean; handover: boolean; discount: boolean };
}

const METHOD_BAR: Record<string, string> = {
    cash: 'bg-emerald-500',
    transfer: 'bg-sky-500',
    debit: 'bg-primary',
    credit: 'bg-violet-500',
    flow: 'bg-amber-500',
};

const closeUnlessError = (close: () => void) => (page: { props: unknown }) => {
    if (!(page.props as SharedData).flash?.error) close();
};

export default function CashIndex(props: Props) {
    const {
        date,
        date_label,
        register,
        registers,
        payments,
        expenses,
        totals,
        my_pending,
        handovers_summary,
        handovers,
        owners,
        debtors,
        expense_categories,
        methods,
        can_confirm,
        can,
    } = props;
    const { isOwner } = useRoles();
    const allowed = useCan();
    const [showExpenses, setShowExpenses] = useState(false);
    const [dialog, setDialog] = useState<null | 'open' | 'close' | 'handover' | 'expense' | 'sale'>(null);
    // Detalle por medio de pago (o el resumen del día).
    const [detail, setDetail] = useState<string | null>(null);
    const go = (fecha: string) => router.get(route('admin.cash.index'), { fecha }, { preserveState: true, preserveScroll: true, replace: true });
    const isToday = date === props.today;
    const net = totals.income - totals.expenses;
    const owed = handovers_summary.reduce((s, h) => s + Math.max(h.pending, 0), 0);
    const unconfirmedTotal = handovers_summary.reduce((s, h) => s + h.unconfirmed, 0);
    const showMine = !isOwner || my_pending.collected_cash > 0 || my_pending.pending !== 0;
    const methodList = Object.entries(totals.by_method).filter(([, m]) => m.amount > 0);

    return (
        <AdminLayout title="Caja y rendiciones">
            {/* Encabezado */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0">
                    <div className="text-primary mb-1 flex items-center gap-2 text-xs font-semibold tracking-wider uppercase">
                        Caja y rendiciones
                        {isToday && <span className="bg-ball text-ball-foreground rounded-full px-2 py-0.5 text-[10px]">Hoy</span>}
                    </div>
                    <h1 className="font-display truncate text-2xl font-bold sm:text-3xl">{date_label}</h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="bg-card flex items-center rounded-xl border p-1 shadow-xs">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => go(addDaysIso(date, -1))} aria-label="Día anterior">
                            <ChevronLeft />
                        </Button>
                        <Button
                            variant={isToday ? 'secondary' : 'ghost'}
                            size="sm"
                            className="h-8 px-3 font-semibold"
                            onClick={() => go(props.today)}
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
                    {can.expense && (
                        <Button variant="outline" onClick={() => setDialog('expense')}>
                            <Receipt /> Registrar gasto
                        </Button>
                    )}
                    {can.sale && (
                        <Button onClick={() => setDialog('sale')}>
                            <ShoppingBag /> Venta de mesón
                        </Button>
                    )}
                </div>
            </div>

            {/* Caja + cifras del día */}
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
                <RegisterCard
                    register={register}
                    orphans={props.orphans}
                    methods={methods}
                    canManage={can.register}
                    onOpen={() => setDialog('open')}
                    onClose={() => setDialog('close')}
                />
                <div className="grid gap-4 lg:col-span-2">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <StatCard
                            label="Ingresos del día"
                            value={clp(totals.income)}
                            icon={ArrowUpRight}
                            tone="success"
                            hint={`${payments.filter((p) => p.status.value === 'paid').length} pagos`}
                        />
                        <button
                            type="button"
                            onClick={() => setShowExpenses(true)}
                            className="focus-visible:ring-ring rounded-2xl text-left focus-visible:ring-2 focus-visible:outline-none"
                        >
                            <StatCard
                                label="Gastos del día"
                                value={clp(totals.expenses)}
                                icon={ArrowDownRight}
                                tone={totals.expenses ? 'danger' : 'muted'}
                                className="hover:border-primary/50 h-full transition"
                                hint={
                                    <>
                                        {expenses.length} registrados · <span className="text-primary font-semibold">Ver detalle</span>
                                    </>
                                }
                            />
                        </button>
                        <StatCard
                            label="Resultado"
                            value={clp(net)}
                            icon={Wallet}
                            tone={net >= 0 ? 'ball' : 'danger'}
                            className="col-span-2 sm:col-span-1"
                            hint="Ingresos menos gastos"
                        />
                    </div>
                    <div className="bg-card rounded-2xl border p-5 shadow-xs">
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-sm font-bold">Por medio de pago</h2>
                            {totals.income > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setDetail(SUMMARY)}
                                    className="text-primary flex items-center gap-1 text-xs font-semibold hover:underline"
                                >
                                    <ListChecks className="size-3.5" /> Resumen del día · {clp(totals.income)}
                                </button>
                            ) : (
                                <span className="tabular text-muted-foreground text-xs">{clp(totals.income)}</span>
                            )}
                        </div>
                        {totals.income === 0 ? (
                            <p className="text-muted-foreground text-sm">Aún no hay cobros en este día.</p>
                        ) : (
                            <>
                                <div className="bg-muted flex h-3 overflow-hidden rounded-full">
                                    {methodList.map(([k, m]) => (
                                        <div
                                            key={k}
                                            className={cn('h-full', METHOD_BAR[k] ?? 'bg-slate-400')}
                                            style={{ width: `${(m.amount / totals.income) * 100}%` }}
                                            title={`${m.label}: ${clp(m.amount)}`}
                                        />
                                    ))}
                                </div>
                                <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                                    {Object.entries(totals.by_method)
                                        .filter(([k, m]) => k !== 'flow' || m.amount > 0)
                                        .map(([k, m]) => (
                                            <button
                                                key={k}
                                                type="button"
                                                disabled={!m.amount}
                                                onClick={() => setDetail(k)}
                                                title={m.amount ? `Ver los cobros en ${m.label.toLowerCase()}` : undefined}
                                                className="hover:bg-accent group -mx-2 min-w-0 rounded-lg px-2 py-1 text-left transition disabled:pointer-events-none"
                                            >
                                                <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                                                    <span className={cn('size-2 rounded-full', METHOD_BAR[k] ?? 'bg-slate-400')} />
                                                    {m.label}
                                                </div>
                                                <div
                                                    className={cn(
                                                        'tabular flex items-center gap-1 font-semibold',
                                                        !m.amount && 'text-muted-foreground',
                                                    )}
                                                >
                                                    {clp(m.amount)}
                                                    {m.amount > 0 && (
                                                        <span className="text-primary text-[11px] font-semibold opacity-70 group-hover:opacity-100">
                                                            Ver
                                                        </span>
                                                    )}
                                                </div>
                                            </button>
                                        ))}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Rendiciones */}
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
                {handovers_summary.length > 0 && (
                    <div className="bg-card overflow-hidden rounded-2xl border shadow-xs lg:col-span-2">
                        <div className="flex flex-col gap-3 border-b p-5 sm:flex-row sm:items-end sm:justify-between">
                            <div>
                                <h2 className="font-bold">¿Cuánto debe cada encargado?</h2>
                                <p className="text-muted-foreground text-xs">
                                    Efectivo cobrado menos gastos en efectivo y lo ya rendido. Acumulado, no solo de hoy.
                                </p>
                            </div>
                            <div className="text-left sm:text-right">
                                <div className={cn('tabular font-display text-3xl font-bold', owed > 0 ? 'text-amber-600' : 'text-emerald-600')}>
                                    {owed > 0 ? clp(owed) : 'Todo rendido'}
                                </div>
                                <div className="text-muted-foreground text-xs">
                                    {owed > 0 ? 'por rendir en total' : 'nadie tiene efectivo pendiente'}
                                    {unconfirmedTotal > 0 && (
                                        <span className="font-semibold text-amber-600"> · {clp(unconfirmedTotal)} por confirmar</span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <ul className="divide-y">
                            {handovers_summary.map((h) => {
                                const base = Math.max(h.collected_cash - h.cash_expenses, 1);
                                const handedPct = Math.min((h.handed / base) * 100, 100);
                                const confirmedPct = Math.min(((h.handed - h.unconfirmed) / base) * 100, 100);
                                return (
                                    <li
                                        key={h.user.id}
                                        className={cn(
                                            'grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center',
                                            h.pending > 0 && 'bg-amber-50/60 dark:bg-amber-500/5',
                                        )}
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            <span
                                                className={cn(
                                                    'flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold',
                                                    h.pending > 0
                                                        ? 'bg-amber-400 text-amber-950'
                                                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                                                )}
                                            >
                                                {initials(h.user.name)}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate font-semibold">{h.user.name}</div>
                                                <div className="tabular text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
                                                    <span>Cobró {clp(h.collected_cash)}</span>
                                                    {h.cash_expenses > 0 && <span>Gastó {clp(h.cash_expenses)}</span>}
                                                    <span>Rindió {clp(h.handed)}</span>
                                                    {h.unconfirmed > 0 && (
                                                        <span className="font-semibold text-amber-600">{clp(h.unconfirmed)} sin confirmar</span>
                                                    )}
                                                </div>
                                                <div className="bg-muted relative mt-2 h-1.5 overflow-hidden rounded-full">
                                                    <div
                                                        className="absolute inset-y-0 left-0 rounded-full bg-amber-300"
                                                        style={{ width: `${handedPct}%` }}
                                                    />
                                                    <div
                                                        className="absolute inset-y-0 left-0 rounded-full bg-emerald-500"
                                                        style={{ width: `${Math.max(confirmedPct, 0)}%` }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="tabular text-right sm:min-w-32">
                                            {h.pending > 0 ? (
                                                <>
                                                    <div className="font-display text-xl font-bold text-amber-600">{clp(h.pending)}</div>
                                                    <div className="text-[11px] font-semibold tracking-wide text-amber-700/80 uppercase dark:text-amber-300/80">
                                                        Por rendir
                                                    </div>
                                                </>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-600">
                                                    <CheckCircle2 className="size-4" /> Al día
                                                </span>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}

                <div className={cn('grid content-start gap-4', handovers_summary.length === 0 && 'lg:col-span-3 lg:grid-cols-2')}>
                    {showMine && (
                        <div className="bg-court-pattern bg-court rounded-2xl border p-5 text-white shadow-xs">
                            <div className="flex items-center justify-between">
                                <div className="text-xs font-semibold tracking-wider text-white/60 uppercase">Mi efectivo por rendir</div>
                                <HandCoins className="text-ball size-5" />
                            </div>
                            <div className={cn('tabular font-display mt-2 text-4xl font-bold', my_pending.pending > 0 ? 'text-ball' : 'text-white')}>
                                {clp(my_pending.pending)}
                            </div>
                            <dl className="tabular mt-3 grid grid-cols-2 gap-y-1 text-xs text-white/70">
                                <dt>Cobrado en efectivo</dt>
                                <dd className="text-right text-white">{clp(my_pending.collected_cash)}</dd>
                                <dt>Gastos en efectivo</dt>
                                <dd className="text-right text-white">−{clp(my_pending.cash_expenses)}</dd>
                                <dt>Ya rendido</dt>
                                <dd className="text-right text-white">−{clp(my_pending.handed)}</dd>
                                {my_pending.unconfirmed > 0 && (
                                    <>
                                        <dt className="text-amber-300">Sin confirmar</dt>
                                        <dd className="text-right text-amber-300">{clp(my_pending.unconfirmed)}</dd>
                                    </>
                                )}
                            </dl>
                            <Button
                                className="bg-ball text-ball-foreground hover:bg-ball/90 mt-4 w-full font-semibold"
                                disabled={my_pending.pending <= 0 || !can.handover}
                                onClick={() => setDialog('handover')}
                            >
                                <HandCoins /> Rendir
                            </Button>
                        </div>
                    )}

                    <div className="bg-card rounded-2xl border shadow-xs">
                        <div className="border-b px-5 py-4">
                            <h2 className="font-bold">Rendiciones</h2>
                            <p className="text-muted-foreground text-xs">Últimas 20 entregas al dueño.</p>
                        </div>
                        {handovers.length === 0 ? (
                            <p className="text-muted-foreground px-5 py-6 text-sm">Aún no hay rendiciones.</p>
                        ) : (
                            <ul className="max-h-96 divide-y overflow-y-auto">
                                {handovers.map((h) => (
                                    <li key={h.id} className="flex items-center gap-3 px-5 py-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-semibold">
                                                {h.from ?? '—'}
                                                {h.to && <span className="text-muted-foreground font-normal"> → {h.to}</span>}
                                            </div>
                                            <div className="text-muted-foreground truncate text-xs">
                                                {h.handed_at} · {h.method}
                                                {h.confirmed && h.confirmed_by && ` · Confirmó ${h.confirmed_by}`}
                                                {h.notes && ` · ${h.notes}`}
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 flex-col items-end gap-1">
                                            <span className="tabular text-sm font-bold">{clp(h.amount)}</span>
                                            {h.confirmed ? (
                                                <EnumBadge tone="success">
                                                    <Check className="size-3" /> Confirmada
                                                </EnumBadge>
                                            ) : can_confirm ? (
                                                <ConfirmAction
                                                    size="sm"
                                                    className="h-7 px-2.5 text-xs"
                                                    title={`¿Confirmar ${clp(h.amount)} de ${h.from}?`}
                                                    description="Confirma solo si recibiste el dinero."
                                                    href={route('admin.handovers.confirm', h.id)}
                                                    confirmLabel="Sí, lo recibí"
                                                >
                                                    <Check /> Confirmar
                                                </ConfirmAction>
                                            ) : (
                                                <EnumBadge tone="warning">
                                                    <Clock className="size-3" /> Por confirmar
                                                </EnumBadge>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </div>

            {/* Movimientos */}
            <Tabs defaultValue="payments" className="mt-6">
                <TabsList className="scrollbar-none w-full justify-start overflow-x-auto sm:w-auto">
                    <TabsTrigger value="payments">Pagos ({payments.length})</TabsTrigger>
                    <TabsTrigger value="expenses">Gastos ({expenses.length})</TabsTrigger>
                    <TabsTrigger value="debtors">Deudores ({debtors.length})</TabsTrigger>
                    <TabsTrigger value="registers">Cierres de caja</TabsTrigger>
                </TabsList>

                <TabsContent value="payments">
                    {payments.length === 0 ? (
                        <EmptyState icon={Wallet} title="Sin pagos este día" />
                    ) : (
                        <div className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                            <ul className="divide-y">
                                {payments.map((p) => {
                                    const refunded = p.status.value !== 'paid';
                                    return (
                                        <li
                                            key={p.id}
                                            className={cn('flex items-center gap-3 px-4 py-3 sm:px-5', refunded && 'text-muted-foreground')}
                                        >
                                            <span className="tabular w-11 shrink-0 text-sm font-semibold">{p.time}</span>
                                            <div className="min-w-0 flex-1">
                                                <div className={cn('truncate text-sm font-medium', refunded && 'line-through')}>{p.concept}</div>
                                                <div className="text-muted-foreground truncate text-xs">
                                                    {[p.group, p.payer, p.received_by && `recibió ${p.received_by}`].filter(Boolean).join(' · ')}
                                                </div>
                                            </div>
                                            <EnumBadge value={p.method} className="hidden sm:inline-flex" />
                                            {refunded && <EnumBadge value={p.status} />}
                                            <span className={cn('tabular w-24 shrink-0 text-right font-bold', refunded && 'line-through')}>
                                                {clp(p.amount)}
                                            </span>
                                            {can.refund && (
                                                <div className="w-9 shrink-0">
                                                    {!refunded && !p.online && (
                                                        <ConfirmAction
                                                            variant="ghost"
                                                            size="icon"
                                                            className="text-muted-foreground hover:text-destructive size-8"
                                                            title={
                                                                p.sale_id
                                                                    ? `¿Reembolsar ${clp(p.amount)} y anular la venta?`
                                                                    : `¿Reembolsar ${clp(p.amount)}?`
                                                            }
                                                            description={
                                                                p.sale_id
                                                                    ? `${p.concept}. El pago queda anulado; si la venta queda sin pagos, se anula y las unidades vuelven al stock.`
                                                                    : `${p.concept}. El pago queda anulado y el saldo vuelve a quedar pendiente.${p.method.value === 'cash' ? (register ? ' El efectivo sale de la caja abierta.' : ' No hay caja abierta: el efectivo devuelto no quedará en ningún cierre.') : ''}`
                                                            }
                                                            href={route('admin.payments.refund', p.id)}
                                                            reasonLabel="Motivo del reembolso"
                                                            reasonRequired
                                                            destructive
                                                            confirmLabel="Reembolsar"
                                                            aria-label="Reembolsar"
                                                        >
                                                            <Undo2 />
                                                        </ConfirmAction>
                                                    )}
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}
                </TabsContent>

                <TabsContent value="expenses">
                    {expenses.length === 0 ? (
                        <EmptyState
                            icon={Receipt}
                            title="Sin gastos este día"
                            action={
                                can.expense && (
                                    <Button variant="outline" onClick={() => setDialog('expense')}>
                                        <Receipt /> Registrar gasto
                                    </Button>
                                )
                            }
                        />
                    ) : (
                        <div className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                            <ul className="divide-y">
                                {expenses.map((e) => (
                                    <li key={e.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600">
                                            <ArrowDownRight className="size-4" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-medium">{e.description}</div>
                                            <div className="text-muted-foreground truncate text-xs">
                                                {e.category} · {e.method}
                                                {e.created_by && ` · ${e.created_by}`}
                                            </div>
                                        </div>
                                        <span className="tabular shrink-0 font-bold text-rose-600">−{clp(e.amount)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </TabsContent>

                <TabsContent value="debtors">
                    <Link href={route('admin.debts.index')} className="text-primary mb-3 inline-block text-sm font-semibold hover:underline">
                        Ver todos los deudores con el detalle de cada cobro →
                    </Link>
                    {debtors.length === 0 ? (
                        <EmptyState icon={CheckCircle2} title="Nadie debe" description="No hay jugadores con saldo pendiente." />
                    ) : (
                        <div className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                            <ul className="divide-y">
                                {debtors.map((d) => (
                                    <li key={d.user.id}>
                                        <Link
                                            href={route('admin.members.show', d.user.id)}
                                            className="hover:bg-muted/40 flex items-center gap-3 px-4 py-3 transition-colors sm:px-5"
                                        >
                                            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-xs font-bold text-amber-700 dark:text-amber-300">
                                                {initials(d.user.name)}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-sm font-semibold">{d.user.name}</div>
                                                <div className="text-muted-foreground truncate text-xs">
                                                    {d.items} {d.items === 1 ? 'cargo' : 'cargos'}
                                                    {d.oldest && ` · desde el ${d.oldest}`}
                                                    {d.user.phone && ` · ${d.user.phone}`}
                                                </div>
                                            </div>
                                            <span className="tabular shrink-0 font-bold text-amber-600">{clp(d.balance)}</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </TabsContent>

                <TabsContent value="registers">
                    {registers.length === 0 ? (
                        <EmptyState icon={Lock} title="Aún no hay cierres de caja" />
                    ) : (
                        <div className="bg-card overflow-x-auto rounded-2xl border shadow-xs">
                            <table className="tabular w-full min-w-[560px] text-sm">
                                <thead>
                                    <tr className="bg-muted/40 text-muted-foreground border-b text-left text-[11px] tracking-wider uppercase">
                                        <th className="py-3 pl-5 font-semibold">Apertura</th>
                                        <th className="py-3 font-semibold">Cierre</th>
                                        <th className="py-3 text-right font-semibold">Esperado</th>
                                        <th className="py-3 text-right font-semibold">Contado</th>
                                        <th className="py-3 pr-5 text-right font-semibold">Diferencia</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {registers.map((r) => {
                                        const counted = sum(r.counted);
                                        const expected = r.counted
                                            ? Object.keys(r.counted).reduce((s, k) => s + (r.expected?.[k] ?? 0), 0)
                                            : sum(r.expected);
                                        const diff = r.difference ?? 0;
                                        return (
                                            <tr key={r.id}>
                                                <td className="py-3 pl-5">
                                                    <div className="font-medium">{r.opened_at}</div>
                                                    <div className="text-muted-foreground text-xs">{r.opened_by}</div>
                                                </td>
                                                <td className="py-3">
                                                    <div className="font-medium">{r.closed_at}</div>
                                                    <div className="text-muted-foreground max-w-56 truncate text-xs" title={r.notes ?? undefined}>
                                                        {r.closed_by}
                                                        {r.notes && ` · ${r.notes}`}
                                                    </div>
                                                </td>
                                                <td className="py-3 text-right">{clp(expected)}</td>
                                                <td className="py-3 text-right">{clp(counted)}</td>
                                                <td
                                                    className={cn(
                                                        'py-3 pr-5 text-right font-bold',
                                                        diff === 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : 'text-amber-600',
                                                    )}
                                                >
                                                    {diff === 0 ? 'Cuadrada' : `${diff > 0 ? '+' : '−'}${clp(Math.abs(diff))}`}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </TabsContent>
            </Tabs>

            <OpenRegisterDialog open={dialog === 'open'} onOpenChange={(v) => setDialog(v ? 'open' : null)} />
            {register && (
                <CloseRegisterDialog
                    open={dialog === 'close'}
                    onOpenChange={(v) => setDialog(v ? 'close' : null)}
                    register={register}
                    methods={methods}
                />
            )}
            <HandoverDialog
                open={dialog === 'handover'}
                onOpenChange={(v) => setDialog(v ? 'handover' : null)}
                pending={my_pending.pending}
                owners={owners}
            />
            <ExpenseDialog
                open={dialog === 'expense'}
                onOpenChange={(v) => setDialog(v ? 'expense' : null)}
                categories={expense_categories}
                methods={methods}
                date={date}
                storeRoute={route('admin.expenses.store')}
            />
            <ExpensesDetailDialog
                open={showExpenses}
                onOpenChange={setShowExpenses}
                expenses={expenses}
                date={date}
                dateLabel={date_label}
                canSeeMonth={allowed('finance.view')}
            />
            {detail && (
                <MethodDetailDialog
                    key={detail}
                    open
                    initial={detail}
                    onOpenChange={(v) => !v && setDetail(null)}
                    payments={payments}
                    byMethod={totals.by_method}
                    methods={methods}
                    colors={METHOD_BAR}
                    dateLabel={date_label}
                    canEdit={can.refund}
                />
            )}
            <SaleDialog
                open={dialog === 'sale'}
                onOpenChange={(v) => setDialog(v ? 'sale' : null)}
                methods={methods}
                products={props.products}
                registerOpen={!!register}
                canChangePrice={can.discount}
                today={props.today}
                viewing={props.date}
                backdateDays={props.backdate_days}
            />
        </AdminLayout>
    );
}

function sum(o: Record<string, number> | null | undefined) {
    return o ? Object.values(o).reduce((s, v) => s + (Number(v) || 0), 0) : 0;
}

function RegisterCard({
    register,
    orphans,
    methods,
    canManage,
    onOpen,
    onClose,
}: {
    register: Props['register'];
    orphans: Props['orphans'];
    methods: Option[];
    canManage: boolean;
    onOpen: () => void;
    onClose: () => void;
}) {
    if (!register) {
        return (
            <div className="bg-card flex flex-col justify-between rounded-2xl border border-dashed p-5 shadow-xs">
                <div>
                    <div className="text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-wider uppercase">
                        <Lock className="size-3.5" /> Caja cerrada
                    </div>
                    <p className="text-muted-foreground mt-2 text-sm">Abre la caja al comenzar el turno para cuadrar el efectivo al cierre.</p>
                    {orphans && orphans.count > 0 && (
                        <p className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300">
                            Hoy hay {orphans.count} {orphans.count === 1 ? 'cobro' : 'cobros'} por {clp(orphans.amount)} sin caja. Se sumarán a la
                            caja cuando la abras.
                        </p>
                    )}
                </div>
                <Button className="mt-4 w-full" onClick={onOpen} disabled={!canManage}>
                    <LockOpen /> Abrir caja
                </Button>
            </div>
        );
    }
    const label = (k: string) => methods.find((m) => m.value === k)?.label ?? k;
    return (
        <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50/70 p-5 shadow-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-700 uppercase dark:text-emerald-300">
                    <span className="live-dot relative inline-block size-2 rounded-full bg-emerald-500" /> Caja abierta
                </div>
                <span className="text-muted-foreground text-xs">desde {register.opened_at}</span>
            </div>
            <div className="text-muted-foreground mt-3 text-xs">Efectivo que debería haber</div>
            <div className="tabular font-display text-4xl font-bold">{clp(register.expected.cash ?? 0)}</div>
            <div className="text-muted-foreground mt-1 text-xs">
                Fondo inicial {clp(register.opening_amount)}
                {register.opened_by && ` · abrió ${register.opened_by}`}
            </div>
            <dl className="tabular mt-3 grid grid-cols-2 gap-y-1 border-t border-emerald-600/15 pt-3 text-xs">
                {Object.entries(register.expected)
                    .filter(([k]) => k !== 'cash')
                    .map(([k, v]) => (
                        <div key={k} className="contents">
                            <dt className="text-muted-foreground">{label(k)}</dt>
                            <dd className="text-right font-medium">{clp(v)}</dd>
                        </div>
                    ))}
            </dl>
            <Button variant="outline" className="bg-background mt-4 w-full" onClick={onClose} disabled={!canManage}>
                <Lock /> Cerrar caja
            </Button>
        </div>
    );
}

function OpenRegisterDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
    const form = useForm({ opening_amount: '' as number | '' });
    useEffect(() => {
        if (open) form.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-sm">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.transform((d) => ({ opening_amount: d.opening_amount || 0 }));
                        form.post(route('admin.cash.open'), {
                            preserveScroll: true,
                            preserveState: true,
                            onSuccess: closeUnlessError(() => onOpenChange(false)),
                        });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Abrir caja</DialogTitle>
                        <DialogDescription>Cuenta el efectivo con que parte el turno (sencillo).</DialogDescription>
                    </DialogHeader>
                    <Field label="Fondo inicial" error={form.errors.opening_amount}>
                        <MoneyInput
                            value={form.data.opening_amount}
                            onChange={(v) => form.setData('opening_amount', v)}
                            autoFocus
                            className="[&_input]:h-12 [&_input]:text-lg"
                        />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Abrir caja
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function CloseRegisterDialog({
    open,
    onOpenChange,
    register,
    methods,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    register: NonNullable<Props['register']>;
    methods: Option[];
}) {
    const [counted, setCounted] = useState<Record<string, number | ''>>({});
    const [notes, setNotes] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (open) {
            setCounted({});
            setNotes('');
        }
    }, [open]);
    const keys = Object.keys(register.expected);
    const filled = keys.filter((k) => counted[k] !== '' && counted[k] !== undefined);
    const diff = filled.reduce((s, k) => s + Number(counted[k]) - (register.expected[k] ?? 0), 0);
    const label = (k: string) => methods.find((m) => m.value === k)?.label ?? k;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Cerrar caja</DialogTitle>
                    <DialogDescription>Cuenta lo que hay por cada medio. Deja en blanco lo que no vas a cuadrar.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-3">
                    {keys.map((k) => {
                        const v = counted[k];
                        const d = v === '' || v === undefined ? null : Number(v) - register.expected[k];
                        return (
                            <div key={k} className="grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-3">
                                <div className="min-w-0">
                                    <div className="text-sm font-medium">{label(k)}</div>
                                    <div className="tabular text-muted-foreground text-xs">
                                        Esperado {clp(register.expected[k])}
                                        {d !== null && d !== 0 && (
                                            <span className={cn('ml-1 font-semibold', d < 0 ? 'text-rose-600' : 'text-amber-600')}>
                                                ({d > 0 ? '+' : '−'}
                                                {clp(Math.abs(d))})
                                            </span>
                                        )}
                                        {d === 0 && <Check className="ml-1 inline size-3 text-emerald-600" />}
                                    </div>
                                </div>
                                <MoneyInput
                                    value={v ?? ''}
                                    onChange={(x) => setCounted((c) => ({ ...c, [k]: x }))}
                                    placeholder={String(register.expected[k])}
                                />
                            </div>
                        );
                    })}
                </div>
                {filled.length > 0 && (
                    <div
                        className={cn(
                            'rounded-xl px-4 py-3 text-sm font-semibold',
                            diff === 0
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : diff < 0
                                  ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
                        )}
                    >
                        {diff === 0 ? 'La caja cuadra.' : diff < 0 ? `Faltan ${clp(-diff)}.` : `Sobran ${clp(diff)}.`}
                    </div>
                )}
                <Textarea rows={2} placeholder="Notas del cierre (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Volver
                    </Button>
                    <Button
                        disabled={busy || filled.length === 0}
                        onClick={() => {
                            setBusy(true);
                            router.post(
                                route('admin.cash.close', register.id),
                                {
                                    counted: Object.fromEntries(
                                        keys.map((k) => [k, counted[k] === '' || counted[k] === undefined ? null : counted[k]]),
                                    ),
                                    notes: notes || null,
                                },
                                {
                                    preserveScroll: true,
                                    preserveState: true,
                                    onSuccess: closeUnlessError(() => onOpenChange(false)),
                                    onFinish: () => setBusy(false),
                                },
                            );
                        }}
                    >
                        {busy && <Loader2 className="animate-spin" />}
                        Cerrar caja
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function HandoverDialog({
    open,
    onOpenChange,
    pending,
    owners,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    pending: number;
    owners: { id: number; name: string }[];
}) {
    const form = useForm({ amount: '' as number | '', method: 'cash', to_user_id: '' as number | '', notes: '' });
    useEffect(() => {
        if (open) {
            form.clearErrors();
            form.setData({ amount: Math.max(pending, 0) || '', method: 'cash', to_user_id: owners.length === 1 ? owners[0].id : '', notes: '' });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    const over = typeof form.data.amount === 'number' && form.data.amount > pending;
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.transform((d) => ({ ...d, to_user_id: d.to_user_id || null, notes: d.notes || null }));
                        form.post(route('admin.handovers.store'), {
                            preserveScroll: true,
                            preserveState: true,
                            onSuccess: closeUnlessError(() => onOpenChange(false)),
                        });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Rendir efectivo</DialogTitle>
                        <DialogDescription>Tienes {clp(pending)} por rendir. El dueño confirma cuando lo recibe.</DialogDescription>
                    </DialogHeader>
                    <Field label="Monto" error={form.errors.amount} hint={over ? 'Es más de lo que tienes por rendir.' : undefined}>
                        <MoneyInput
                            value={form.data.amount}
                            onChange={(v) => form.setData('amount', v)}
                            className="[&_input]:h-12 [&_input]:text-lg [&_input]:font-semibold"
                        />
                    </Field>
                    <Field label="Cómo lo entregas" error={form.errors.method}>
                        <MethodPicker
                            className="sm:grid-cols-2"
                            methods={[
                                { value: 'cash', label: 'En mano' },
                                { value: 'transfer', label: 'Transferencia' },
                            ]}
                            value={form.data.method}
                            onChange={(v) => form.setData('method', v)}
                        />
                    </Field>
                    {owners.length > 0 && (
                        <Field label="A quién" error={form.errors.to_user_id}>
                            <NativeSelect
                                value={form.data.to_user_id}
                                onChange={(e) => form.setData('to_user_id', e.target.value ? Number(e.target.value) : '')}
                            >
                                <option value="">Sin indicar</option>
                                {owners.map((o) => (
                                    <option key={o.id} value={o.id}>
                                        {o.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                    )}
                    <Field label="Notas" error={form.errors.notes}>
                        <Input
                            value={form.data.notes}
                            onChange={(e) => form.setData('notes', e.target.value)}
                            placeholder="Ej.: sobre en la caja fuerte"
                        />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.amount}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Rendir {form.data.amount ? clp(form.data.amount) : ''}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Atajos de texto cuando el club aún no arma su catálogo de productos. */
const QUICK_ITEMS = ['Arriendo de paletas', 'Tubo de pelotas', 'Bebida', 'Agua', 'Grip'];

type SaleProduct = { id: number; name: string; price: number; category: string; track_stock: boolean; stock: number; low: boolean };

/** Línea del carrito de la venta de mesón. */
type CartLine = { key: number; product_id: number | null; concept: string; quantity: number; unit_price: number };

function SaleDialog({
    open,
    onOpenChange,
    methods,
    products,
    registerOpen,
    canChangePrice,
    today,
    viewing,
    backdateDays,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    methods: Option[];
    products: SaleProduct[];
    registerOpen: boolean;
    /** Sin permiso de descuentos, los productos del catálogo se venden a su precio de lista. */
    canChangePrice: boolean;
    today: string;
    viewing: string;
    backdateDays: number;
}) {
    // Días a los que se puede fechar la venta: la jornada en curso y las anteriores (por si no se alcanzó a registrar).
    const saleDays = Array.from({ length: backdateDays + 1 }, (_, i) => addDaysIso(today, -i));
    const [saleDate, setSaleDate] = useState(today);
    const [player, setPlayer] = useState<FoundPlayer | null>(null);
    const [noPlayer, setNoPlayer] = useState(false);
    const [productQuery, setProductQuery] = useState('');
    const [custom, setCustom] = useState(false);
    const [cart, setCart] = useState<CartLine[]>([]);
    const form = useForm({
        product_id: null as number | null,
        concept: '',
        quantity: 1,
        unit_price: '' as number | '',
        method: 'cash',
        customer_name: '',
    });
    const selected = products.find((p) => p.id === form.data.product_id) ?? null;
    // Lo que ya está en el carrito descuenta del stock disponible.
    const inCart = (id: number) => cart.filter((l) => l.product_id === id).reduce((a, l) => a + l.quantity, 0);
    const maxQty = selected?.track_stock ? Math.max(0, selected.stock - inCart(selected.id)) : Infinity;
    const shown = productQuery.trim() ? products.filter((p) => p.name.toLowerCase().includes(productQuery.trim().toLowerCase())) : products;
    const pick = (p: SaleProduct) => {
        form.setData((d) => ({ ...d, product_id: p.id, concept: p.name, unit_price: p.price, quantity: 1 }));
        setProductQuery('');
    };
    useEffect(() => {
        if (open) {
            form.clearErrors();
            setProductQuery('');
            setCustom(false);
            form.setData({ product_id: null, concept: '', quantity: 1, unit_price: '', method: methods[0]?.value ?? 'cash', customer_name: '' });
            // Mirando un día anterior en la Caja, la venta se propone para ese día.
            setSaleDate(saleDays.includes(viewing) ? viewing : today);
            setPlayer(null);
            setNoPlayer(false);
            setCart([]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    const draftReady = !!(form.data.product_id || form.data.concept.trim());
    const draftLine = (): CartLine => ({
        key: Date.now(),
        product_id: form.data.product_id,
        concept: form.data.concept.trim(),
        quantity: form.data.quantity,
        unit_price: form.data.unit_price || 0,
    });
    const lines: CartLine[] = draftReady ? [...cart, draftLine()] : cart;
    const total = lines.reduce((a, l) => a + l.quantity * l.unit_price, 0);
    const addToCart = () => {
        if (!draftReady) return;
        setCart((c) => [...c, draftLine()]);
        form.setData((d) => ({ ...d, product_id: null, concept: '', quantity: 1, unit_price: '' }));
        setCustom(false);
        setProductQuery('');
    };
    const onAccount = form.data.method === 'account';
    // «A la cuenta» solo existe con un jugador elegido.
    const saleMethods: Option[] = player ? [...methods, { value: 'account', label: 'A la cuenta' }] : methods;
    useEffect(() => {
        if (!player && form.data.method === 'account') form.setData('method', methods[0]?.value ?? 'cash');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [player]);
    const ready = lines.length > 0 && (player || noPlayer);
    const itemsError = Object.entries(form.errors as Record<string, string>).find(([k]) => k.startsWith('items'))?.[1];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.transform((d) => ({
                            method: d.method,
                            items: lines.map((l) => ({
                                product_id: l.product_id,
                                concept: l.product_id ? null : l.concept,
                                quantity: l.quantity,
                                unit_price: l.unit_price,
                            })),
                            user_id: player?.id ?? null,
                            customer_name: player ? null : d.customer_name || null,
                            date: saleDate,
                        }));
                        form.post(route('admin.sales.store'), {
                            preserveScroll: true,
                            preserveState: true,
                            onSuccess: closeUnlessError(() => onOpenChange(false)),
                        });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Venta de mesón</DialogTitle>
                        <DialogDescription>Paletas, pelotas, bebidas y todo lo que se vende en recepción.</DialogDescription>
                    </DialogHeader>

                    {!noPlayer ? (
                        <Field label="¿A quién le vendes?" hint="Asociar la venta al jugador permite saber quién consume más y anotarle a la cuenta.">
                            <PlayerSearch
                                value={player}
                                onChange={setPlayer}
                                placeholder="Buscar jugador o escribir un nombre…"
                                onGuest={(name) => {
                                    form.setData('customer_name', name);
                                    setNoPlayer(true);
                                }}
                                guestLabel={(name) => `Vender a «${name}» (no es jugador)`}
                                guestHint="Queda solo el nombre en la venta; no se agrega a la lista de jugadores."
                            />
                            {!player && (
                                <button
                                    type="button"
                                    onClick={() => setNoPlayer(true)}
                                    className="text-muted-foreground justify-self-start text-xs underline-offset-2 hover:underline"
                                >
                                    No es jugador del club
                                </button>
                            )}
                        </Field>
                    ) : (
                        <Field label="Cliente sin ficha" hint="Opcional: un nombre para reconocer la venta.">
                            <div className="flex gap-2">
                                <Input
                                    value={form.data.customer_name}
                                    onChange={(e) => form.setData('customer_name', e.target.value)}
                                    placeholder="Ej.: visita de Juan Pérez"
                                />
                                <Button type="button" variant="outline" onClick={() => setNoPlayer(false)}>
                                    Buscar jugador
                                </Button>
                            </div>
                        </Field>
                    )}

                    {cart.length > 0 && (
                        <div className="grid gap-1 rounded-md border p-2">
                            <p className="text-muted-foreground px-1 text-xs font-medium">En el carrito</p>
                            {cart.map((l) => (
                                <div key={l.key} className="flex items-center justify-between gap-2 px-1 text-sm">
                                    <span className="min-w-0 truncate">
                                        {l.quantity} × {l.concept}
                                    </span>
                                    <span className="flex shrink-0 items-center gap-2">
                                        <span className="tabular">{clp(l.quantity * l.unit_price)}</span>
                                        <button
                                            type="button"
                                            onClick={() => setCart((c) => c.filter((x) => x.key !== l.key))}
                                            className="text-muted-foreground hover:text-destructive"
                                            aria-label={`Quitar ${l.concept}`}
                                        >
                                            <Trash2 className="size-4" />
                                        </button>
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {products.length > 0 ? (
                        <Field
                            label={cart.length > 0 ? 'Otro producto' : 'Producto'}
                            error={form.errors.product_id || form.errors.concept || itemsError}
                        >
                            {selected ? (
                                <div className="bg-accent/40 flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                                    <span className="min-w-0">
                                        <span className="block truncate font-medium">{selected.name}</span>
                                        <span className="text-muted-foreground text-xs">
                                            {clp(selected.price)}
                                            {selected.track_stock && ` · quedan ${selected.stock}`}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => form.setData((d) => ({ ...d, product_id: null, concept: '', unit_price: '' }))}
                                        className="text-muted-foreground hover:text-foreground"
                                        aria-label="Cambiar producto"
                                    >
                                        <X className="size-4" />
                                    </button>
                                </div>
                            ) : custom ? (
                                <div className="flex gap-2">
                                    <Input
                                        value={form.data.concept}
                                        onChange={(e) => form.setData('concept', e.target.value)}
                                        placeholder="¿Qué se vendió?"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            setCustom(false);
                                            form.setData('concept', '');
                                        }}
                                    >
                                        Catálogo
                                    </Button>
                                </div>
                            ) : (
                                <>
                                    <Input value={productQuery} onChange={(e) => setProductQuery(e.target.value)} placeholder="Buscar producto…" />
                                    <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto">
                                        {shown.map((p) => {
                                            const out = p.track_stock && p.stock <= 0;
                                            return (
                                                <button
                                                    key={p.id}
                                                    type="button"
                                                    disabled={out}
                                                    onClick={() => pick(p)}
                                                    className="hover:border-primary hover:bg-primary/5 rounded-lg border px-2.5 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    <span className="block truncate font-medium">{p.name}</span>
                                                    <span className="text-muted-foreground flex items-center justify-between gap-1 text-xs">
                                                        <span className="tabular">{clp(p.price)}</span>
                                                        {p.track_stock && (
                                                            <span
                                                                className={cn(
                                                                    'tabular',
                                                                    out ? 'text-destructive font-semibold' : p.low && 'font-semibold text-amber-600',
                                                                )}
                                                            >
                                                                {out ? 'Agotado' : `${p.stock} u.`}
                                                            </span>
                                                        )}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                        {shown.length === 0 && (
                                            <p className="text-muted-foreground col-span-2 px-1 py-2 text-sm">Sin productos con ese nombre.</p>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCustom(true);
                                            form.setData('concept', productQuery.trim());
                                        }}
                                        className="text-muted-foreground justify-self-start text-xs underline-offset-2 hover:underline"
                                    >
                                        Otro producto (fuera del catálogo)
                                    </button>
                                </>
                            )}
                        </Field>
                    ) : (
                        <Field
                            label={cart.length > 0 ? 'Otro producto' : 'Producto'}
                            error={form.errors.concept || itemsError}
                            hint="Arma el catálogo en Productos para elegirlos con su precio y llevar el stock."
                        >
                            <Input
                                value={form.data.concept}
                                onChange={(e) => form.setData('concept', e.target.value)}
                                placeholder="¿Qué se vendió?"
                            />
                            <div className="flex flex-wrap gap-1.5">
                                {QUICK_ITEMS.map((q) => (
                                    <button
                                        key={q}
                                        type="button"
                                        onClick={() => form.setData('concept', q)}
                                        className={cn(
                                            'rounded-full border px-2.5 py-1 text-xs font-medium transition',
                                            form.data.concept === q ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-accent',
                                        )}
                                    >
                                        {q}
                                    </button>
                                ))}
                            </div>
                        </Field>
                    )}
                    {(products.length === 0 || selected || custom) && (
                        <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                            <Field label="Cantidad" error={form.errors.quantity}>
                                <div className="flex h-10 items-center rounded-md border">
                                    <button
                                        type="button"
                                        className="text-muted-foreground hover:text-foreground h-full w-9 text-lg"
                                        onClick={() => form.setData('quantity', Math.max(1, form.data.quantity - 1))}
                                    >
                                        −
                                    </button>
                                    <span className="tabular flex-1 text-center font-semibold">{form.data.quantity}</span>
                                    <button
                                        type="button"
                                        className="text-muted-foreground hover:text-foreground h-full w-9 text-lg"
                                        disabled={form.data.quantity >= maxQty}
                                        onClick={() => form.setData('quantity', Math.min(maxQty, form.data.quantity + 1))}
                                    >
                                        +
                                    </button>
                                </div>
                            </Field>
                            <Field
                                label="Precio unitario"
                                error={form.errors.unit_price}
                                hint={
                                    selected && !canChangePrice ? 'Precio del catálogo. Para cambiarlo se necesita permiso de descuentos.' : undefined
                                }
                            >
                                <MoneyInput
                                    value={form.data.unit_price}
                                    onChange={(v) => form.setData('unit_price', v)}
                                    disabled={!!selected && !canChangePrice}
                                />
                            </Field>
                        </div>
                    )}
                    <Button type="button" variant="outline" className="justify-self-start" disabled={!draftReady} onClick={addToCart}>
                        <Plus /> Agregar otro producto
                    </Button>
                    <Field
                        label="Medio de pago"
                        error={form.errors.method}
                        hint={onAccount ? `Queda como deuda de ${player?.name}; se cobra después desde su ficha o la caja.` : undefined}
                    >
                        <MethodPicker methods={saleMethods} value={form.data.method} onChange={(v) => form.setData('method', v)} />
                    </Field>
                    <Field
                        label="Fecha de la venta"
                        hint={
                            saleDate !== today
                                ? `Queda registrada el ${dayName(saleDate)}: cuenta para ese día en Caja y Finanzas. Útil si no se alcanzó a anotar en su jornada.`
                                : undefined
                        }
                    >
                        <NativeSelect
                            value={saleDate}
                            onChange={(e) => setSaleDate(e.target.value)}
                            className={cn(saleDate !== today && 'border-amber-400 bg-amber-50 dark:bg-amber-500/10')}
                        >
                            {saleDays.map((d, i) => (
                                <option key={d} value={d}>
                                    {i === 0 ? 'Hoy' : i === 1 ? 'Ayer' : `Hace ${i} días`} · {dayName(d)}
                                </option>
                            ))}
                        </NativeSelect>
                    </Field>
                    {form.data.method === 'cash' && !registerOpen && saleDate === today && <NoRegisterWarning />}
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || !ready}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {onAccount ? `Anotar ${clp(total)}` : `Cobrar ${clp(total)}`}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** «domingo 21/12» */
function dayName(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return `${date.toLocaleDateString('es-CL', { weekday: 'long' })} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}
