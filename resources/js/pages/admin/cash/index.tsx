import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { StatCard } from '@/components/padel/stat-card';
import { MethodPicker } from '@/components/reservations/method-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout, { useRoles } from '@/layouts/admin-layout';
import { addDaysIso, clp, initials, todayIso } from '@/lib/format';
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
    Loader2,
    Lock,
    LockOpen,
    Receipt,
    ShoppingBag,
    Undo2,
    Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';

type Pending = { collected_cash: number; cash_expenses: number; handed: number; unconfirmed: number; pending: number };
type SummaryRow = Pending & { user: { id: number; name: string } };

interface Props {
    date: string;
    date_label: string;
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
    payments: Payment[];
    expenses: { id: number; category: string; description: string; amount: number; method: string; created_by: string | null }[];
    totals: { income: number; expenses: number; by_method: Record<string, { label: string; amount: number }> };
    my_pending: Pending;
    handovers_summary: SummaryRow[];
    handovers: { id: number; from: string | null; to: string | null; amount: number; method: string; handed_at: string; confirmed: boolean; confirmed_by: string | null; notes: string | null }[];
    owners: { id: number; name: string }[];
    debtors: { user: UserBrief; balance: number; oldest: string | null; items: number }[];
    expense_categories: Option[];
    methods: Option[];
    can_confirm: boolean;
}

const METHOD_BAR: Record<string, string> = { cash: 'bg-emerald-500', transfer: 'bg-sky-500', debit: 'bg-primary', credit: 'bg-violet-500', flow: 'bg-amber-500' };

const closeUnlessError = (close: () => void) => (page: { props: unknown }) => {
    if (!(page.props as SharedData).flash?.error) close();
};

export default function CashIndex(props: Props) {
    const { date, date_label, register, registers, payments, expenses, totals, my_pending, handovers_summary, handovers, owners, debtors, expense_categories, methods, can_confirm } = props;
    const { isAdmin, isOwner } = useRoles();
    const [dialog, setDialog] = useState<null | 'open' | 'close' | 'handover' | 'expense' | 'sale'>(null);
    const go = (fecha: string) => router.get(route('admin.cash.index'), { fecha }, { preserveState: true, preserveScroll: true, replace: true });
    const isToday = date === todayIso();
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
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wider text-primary uppercase">
                        Caja y rendiciones
                        {isToday && <span className="rounded-full bg-ball px-2 py-0.5 text-[10px] text-ball-foreground">Hoy</span>}
                    </div>
                    <h1 className="truncate font-display text-2xl font-bold sm:text-3xl">{date_label}</h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-xl border bg-card p-1 shadow-xs">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => go(addDaysIso(date, -1))} aria-label="Día anterior">
                            <ChevronLeft />
                        </Button>
                        <Button variant={isToday ? 'secondary' : 'ghost'} size="sm" className="h-8 px-3 font-semibold" onClick={() => go(todayIso())}>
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
                    <Button variant="outline" onClick={() => setDialog('expense')}>
                        <Receipt /> Registrar gasto
                    </Button>
                    <Button onClick={() => setDialog('sale')}>
                        <ShoppingBag /> Venta de mesón
                    </Button>
                </div>
            </div>

            {/* Caja + cifras del día */}
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
                <RegisterCard register={register} methods={methods} onOpen={() => setDialog('open')} onClose={() => setDialog('close')} />
                <div className="grid gap-4 lg:col-span-2">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <StatCard label="Ingresos del día" value={clp(totals.income)} icon={ArrowUpRight} tone="success" hint={`${payments.filter((p) => p.status.value === 'paid').length} pagos`} />
                        <StatCard label="Gastos del día" value={clp(totals.expenses)} icon={ArrowDownRight} tone={totals.expenses ? 'danger' : 'muted'} hint={`${expenses.length} registrados`} />
                        <StatCard label="Resultado" value={clp(net)} icon={Wallet} tone={net >= 0 ? 'ball' : 'danger'} className="col-span-2 sm:col-span-1" hint="Ingresos menos gastos" />
                    </div>
                    <div className="rounded-2xl border bg-card p-5 shadow-xs">
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-sm font-bold">Por medio de pago</h2>
                            <span className="tabular text-xs text-muted-foreground">{clp(totals.income)}</span>
                        </div>
                        {totals.income === 0 ? (
                            <p className="text-sm text-muted-foreground">Aún no hay cobros en este día.</p>
                        ) : (
                            <>
                                <div className="flex h-3 overflow-hidden rounded-full bg-muted">
                                    {methodList.map(([k, m]) => (
                                        <div key={k} className={cn('h-full', METHOD_BAR[k] ?? 'bg-slate-400')} style={{ width: `${(m.amount / totals.income) * 100}%` }} title={`${m.label}: ${clp(m.amount)}`} />
                                    ))}
                                </div>
                                <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                                    {Object.entries(totals.by_method)
                                        .filter(([k, m]) => k !== 'flow' || m.amount > 0)
                                        .map(([k, m]) => (
                                            <div key={k} className="min-w-0">
                                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                    <span className={cn('size-2 rounded-full', METHOD_BAR[k] ?? 'bg-slate-400')} />
                                                    {m.label}
                                                </div>
                                                <div className={cn('tabular font-semibold', !m.amount && 'text-muted-foreground')}>{clp(m.amount)}</div>
                                            </div>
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
                    <div className="overflow-hidden rounded-2xl border bg-card shadow-xs lg:col-span-2">
                        <div className="flex flex-col gap-3 border-b p-5 sm:flex-row sm:items-end sm:justify-between">
                            <div>
                                <h2 className="font-bold">¿Cuánto debe cada encargado?</h2>
                                <p className="text-xs text-muted-foreground">Efectivo cobrado menos gastos en efectivo y lo ya rendido. Acumulado, no solo de hoy.</p>
                            </div>
                            <div className="text-left sm:text-right">
                                <div className={cn('tabular font-display text-3xl font-bold', owed > 0 ? 'text-amber-600' : 'text-emerald-600')}>{owed > 0 ? clp(owed) : 'Todo rendido'}</div>
                                <div className="text-xs text-muted-foreground">
                                    {owed > 0 ? 'por rendir en total' : 'nadie tiene efectivo pendiente'}
                                    {unconfirmedTotal > 0 && <span className="font-semibold text-amber-600"> · {clp(unconfirmedTotal)} por confirmar</span>}
                                </div>
                            </div>
                        </div>
                        <ul className="divide-y">
                            {handovers_summary.map((h) => {
                                const base = Math.max(h.collected_cash - h.cash_expenses, 1);
                                const handedPct = Math.min((h.handed / base) * 100, 100);
                                const confirmedPct = Math.min(((h.handed - h.unconfirmed) / base) * 100, 100);
                                return (
                                    <li key={h.user.id} className={cn('grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center', h.pending > 0 && 'bg-amber-50/60 dark:bg-amber-500/5')}>
                                        <div className="flex min-w-0 items-center gap-3">
                                            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold', h.pending > 0 ? 'bg-amber-400 text-amber-950' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300')}>
                                                {initials(h.user.name)}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate font-semibold">{h.user.name}</div>
                                                <div className="tabular mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                                                    <span>Cobró {clp(h.collected_cash)}</span>
                                                    {h.cash_expenses > 0 && <span>Gastó {clp(h.cash_expenses)}</span>}
                                                    <span>Rindió {clp(h.handed)}</span>
                                                    {h.unconfirmed > 0 && <span className="font-semibold text-amber-600">{clp(h.unconfirmed)} sin confirmar</span>}
                                                </div>
                                                <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                                                    <div className="absolute inset-y-0 left-0 rounded-full bg-amber-300" style={{ width: `${handedPct}%` }} />
                                                    <div className="absolute inset-y-0 left-0 rounded-full bg-emerald-500" style={{ width: `${Math.max(confirmedPct, 0)}%` }} />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="tabular text-right sm:min-w-32">
                                            {h.pending > 0 ? (
                                                <>
                                                    <div className="font-display text-xl font-bold text-amber-600">{clp(h.pending)}</div>
                                                    <div className="text-[11px] font-semibold tracking-wide text-amber-700/80 uppercase dark:text-amber-300/80">Por rendir</div>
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
                        <div className="rounded-2xl border bg-court-pattern bg-court p-5 text-white shadow-xs">
                            <div className="flex items-center justify-between">
                                <div className="text-xs font-semibold tracking-wider text-white/60 uppercase">Mi efectivo por rendir</div>
                                <HandCoins className="size-5 text-ball" />
                            </div>
                            <div className={cn('tabular mt-2 font-display text-4xl font-bold', my_pending.pending > 0 ? 'text-ball' : 'text-white')}>{clp(my_pending.pending)}</div>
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
                            <Button className="mt-4 w-full bg-ball font-semibold text-ball-foreground hover:bg-ball/90" disabled={my_pending.pending <= 0} onClick={() => setDialog('handover')}>
                                <HandCoins /> Rendir
                            </Button>
                        </div>
                    )}

                    <div className="rounded-2xl border bg-card shadow-xs">
                        <div className="border-b px-5 py-4">
                            <h2 className="font-bold">Rendiciones</h2>
                            <p className="text-xs text-muted-foreground">Últimas 20 entregas al dueño.</p>
                        </div>
                        {handovers.length === 0 ? (
                            <p className="px-5 py-6 text-sm text-muted-foreground">Aún no hay rendiciones.</p>
                        ) : (
                            <ul className="max-h-96 divide-y overflow-y-auto">
                                {handovers.map((h) => (
                                    <li key={h.id} className="flex items-center gap-3 px-5 py-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-semibold">
                                                {h.from ?? '—'}
                                                {h.to && <span className="font-normal text-muted-foreground"> → {h.to}</span>}
                                            </div>
                                            <div className="truncate text-xs text-muted-foreground">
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
                        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
                            <ul className="divide-y">
                                {payments.map((p) => {
                                    const refunded = p.status.value !== 'paid';
                                    return (
                                        <li key={p.id} className={cn('flex items-center gap-3 px-4 py-3 sm:px-5', refunded && 'text-muted-foreground')}>
                                            <span className="tabular w-11 shrink-0 text-sm font-semibold">{p.time}</span>
                                            <div className="min-w-0 flex-1">
                                                <div className={cn('truncate text-sm font-medium', refunded && 'line-through')}>{p.concept}</div>
                                                <div className="truncate text-xs text-muted-foreground">
                                                    {[p.group, p.payer, p.received_by && `recibió ${p.received_by}`].filter(Boolean).join(' · ')}
                                                </div>
                                            </div>
                                            <EnumBadge value={p.method} className="hidden sm:inline-flex" />
                                            {refunded && <EnumBadge value={p.status} />}
                                            <span className={cn('tabular w-24 shrink-0 text-right font-bold', refunded && 'line-through')}>{clp(p.amount)}</span>
                                            {isAdmin && (
                                                <div className="w-9 shrink-0">
                                                    {!refunded && (
                                                        <ConfirmAction
                                                            variant="ghost"
                                                            size="icon"
                                                            className="size-8 text-muted-foreground hover:text-destructive"
                                                            title={`¿Reembolsar ${clp(p.amount)}?`}
                                                            description={`${p.concept}. El pago queda anulado y el saldo vuelve a quedar pendiente.`}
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
                                <Button variant="outline" onClick={() => setDialog('expense')}>
                                    <Receipt /> Registrar gasto
                                </Button>
                            }
                        />
                    ) : (
                        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
                            <ul className="divide-y">
                                {expenses.map((e) => (
                                    <li key={e.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600">
                                            <ArrowDownRight className="size-4" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-medium">{e.description}</div>
                                            <div className="truncate text-xs text-muted-foreground">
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
                    {debtors.length === 0 ? (
                        <EmptyState icon={CheckCircle2} title="Nadie debe" description="No hay jugadores con saldo pendiente." />
                    ) : (
                        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
                            <ul className="divide-y">
                                {debtors.map((d) => (
                                    <li key={d.user.id}>
                                        <Link href={route('admin.members.show', d.user.id)} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5">
                                            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-xs font-bold text-amber-700 dark:text-amber-300">{initials(d.user.name)}</span>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-sm font-semibold">{d.user.name}</div>
                                                <div className="truncate text-xs text-muted-foreground">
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
                        <div className="overflow-x-auto rounded-2xl border bg-card shadow-xs">
                            <table className="tabular w-full min-w-[560px] text-sm">
                                <thead>
                                    <tr className="border-b bg-muted/40 text-left text-[11px] tracking-wider text-muted-foreground uppercase">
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
                                        const expected = r.counted ? Object.keys(r.counted).reduce((s, k) => s + (r.expected?.[k] ?? 0), 0) : sum(r.expected);
                                        const diff = r.difference ?? 0;
                                        return (
                                            <tr key={r.id}>
                                                <td className="py-3 pl-5">
                                                    <div className="font-medium">{r.opened_at}</div>
                                                    <div className="text-xs text-muted-foreground">{r.opened_by}</div>
                                                </td>
                                                <td className="py-3">
                                                    <div className="font-medium">{r.closed_at}</div>
                                                    <div className="max-w-56 truncate text-xs text-muted-foreground" title={r.notes ?? undefined}>
                                                        {r.closed_by}
                                                        {r.notes && ` · ${r.notes}`}
                                                    </div>
                                                </td>
                                                <td className="py-3 text-right">{clp(expected)}</td>
                                                <td className="py-3 text-right">{clp(counted)}</td>
                                                <td className={cn('py-3 pr-5 text-right font-bold', diff === 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : 'text-amber-600')}>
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
            {register && <CloseRegisterDialog open={dialog === 'close'} onOpenChange={(v) => setDialog(v ? 'close' : null)} register={register} methods={methods} />}
            <HandoverDialog open={dialog === 'handover'} onOpenChange={(v) => setDialog(v ? 'handover' : null)} pending={my_pending.pending} owners={owners} />
            <ExpenseDialog open={dialog === 'expense'} onOpenChange={(v) => setDialog(v ? 'expense' : null)} categories={expense_categories} methods={methods} date={date} />
            <SaleDialog open={dialog === 'sale'} onOpenChange={(v) => setDialog(v ? 'sale' : null)} methods={methods} />
        </AdminLayout>
    );
}

function sum(o: Record<string, number> | null | undefined) {
    return o ? Object.values(o).reduce((s, v) => s + (Number(v) || 0), 0) : 0;
}

function RegisterCard({ register, methods, onOpen, onClose }: { register: Props['register']; methods: Option[]; onOpen: () => void; onClose: () => void }) {
    if (!register) {
        return (
            <div className="flex flex-col justify-between rounded-2xl border border-dashed bg-card p-5 shadow-xs">
                <div>
                    <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        <Lock className="size-3.5" /> Caja cerrada
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">Abre la caja al comenzar el turno para cuadrar el efectivo al cierre.</p>
                </div>
                <Button className="mt-4 w-full" onClick={onOpen}>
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
                <span className="text-xs text-muted-foreground">desde {register.opened_at}</span>
            </div>
            <div className="mt-3 text-xs text-muted-foreground">Efectivo que debería haber</div>
            <div className="tabular font-display text-4xl font-bold">{clp(register.expected.cash ?? 0)}</div>
            <div className="mt-1 text-xs text-muted-foreground">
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
            <Button variant="outline" className="mt-4 w-full bg-background" onClick={onClose}>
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
                        form.post(route('admin.cash.open'), { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)) });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Abrir caja</DialogTitle>
                        <DialogDescription>Cuenta el efectivo con que parte el turno (sencillo).</DialogDescription>
                    </DialogHeader>
                    <Field label="Fondo inicial" error={form.errors.opening_amount}>
                        <MoneyInput value={form.data.opening_amount} onChange={(v) => form.setData('opening_amount', v)} autoFocus className="[&_input]:h-12 [&_input]:text-lg" />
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

function CloseRegisterDialog({ open, onOpenChange, register, methods }: { open: boolean; onOpenChange: (v: boolean) => void; register: NonNullable<Props['register']>; methods: Option[] }) {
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
                                    <div className="tabular text-xs text-muted-foreground">
                                        Esperado {clp(register.expected[k])}
                                        {d !== null && d !== 0 && <span className={cn('ml-1 font-semibold', d < 0 ? 'text-rose-600' : 'text-amber-600')}>({d > 0 ? '+' : '−'}{clp(Math.abs(d))})</span>}
                                        {d === 0 && <Check className="ml-1 inline size-3 text-emerald-600" />}
                                    </div>
                                </div>
                                <MoneyInput value={v ?? ''} onChange={(x) => setCounted((c) => ({ ...c, [k]: x }))} placeholder={String(register.expected[k])} />
                            </div>
                        );
                    })}
                </div>
                {filled.length > 0 && (
                    <div className={cn('rounded-xl px-4 py-3 text-sm font-semibold', diff === 0 ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : diff < 0 ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300')}>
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
                                { counted: Object.fromEntries(keys.map((k) => [k, counted[k] === '' || counted[k] === undefined ? null : counted[k]])), notes: notes || null },
                                { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)), onFinish: () => setBusy(false) },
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

function HandoverDialog({ open, onOpenChange, pending, owners }: { open: boolean; onOpenChange: (v: boolean) => void; pending: number; owners: { id: number; name: string }[] }) {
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
                        form.post(route('admin.handovers.store'), { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)) });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Rendir efectivo</DialogTitle>
                        <DialogDescription>Tienes {clp(pending)} por rendir. El dueño confirma cuando lo recibe.</DialogDescription>
                    </DialogHeader>
                    <Field label="Monto" error={form.errors.amount} hint={over ? 'Es más de lo que tienes por rendir.' : undefined}>
                        <MoneyInput value={form.data.amount} onChange={(v) => form.setData('amount', v)} className="[&_input]:h-12 [&_input]:text-lg [&_input]:font-semibold" />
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
                            <NativeSelect value={form.data.to_user_id} onChange={(e) => form.setData('to_user_id', e.target.value ? Number(e.target.value) : '')}>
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
                        <Input value={form.data.notes} onChange={(e) => form.setData('notes', e.target.value)} placeholder="Ej.: sobre en la caja fuerte" />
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

function ExpenseDialog({ open, onOpenChange, categories, methods, date }: { open: boolean; onOpenChange: (v: boolean) => void; categories: Option[]; methods: Option[]; date: string }) {
    const form = useForm({ category: '', description: '', amount: '' as number | '', method: 'cash', spent_on: '' });
    useEffect(() => {
        if (open) {
            form.clearErrors();
            form.setData({ category: categories[0]?.value ?? '', description: '', amount: '', method: 'cash', spent_on: date });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(route('admin.expenses.store'), { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)) });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Registrar gasto</DialogTitle>
                        <DialogDescription>Si lo pagas con efectivo de la caja, se descuenta de lo que tienes por rendir.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Categoría" error={form.errors.category}>
                            <NativeSelect value={form.data.category} onChange={(e) => form.setData('category', e.target.value)}>
                                {categories.map((c) => (
                                    <option key={c.value} value={c.value}>
                                        {c.label}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Fecha" error={form.errors.spent_on}>
                            <Input type="date" value={form.data.spent_on} onChange={(e) => form.setData('spent_on', e.target.value)} />
                        </Field>
                    </div>
                    <Field label="Descripción" error={form.errors.description}>
                        <Input value={form.data.description} onChange={(e) => form.setData('description', e.target.value)} placeholder="Ej.: ampolletas cancha 2" />
                    </Field>
                    <Field label="Monto" error={form.errors.amount}>
                        <MoneyInput value={form.data.amount} onChange={(v) => form.setData('amount', v)} />
                    </Field>
                    <Field label="Pagado con" error={form.errors.method}>
                        <MethodPicker methods={methods} value={form.data.method} onChange={(v) => form.setData('method', v)} />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.amount || !form.data.description.trim()}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Registrar gasto
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

const QUICK_ITEMS = ['Arriendo de paletas', 'Tubo de pelotas', 'Bebida', 'Agua', 'Grip'];

function SaleDialog({ open, onOpenChange, methods }: { open: boolean; onOpenChange: (v: boolean) => void; methods: Option[] }) {
    const [player, setPlayer] = useState<FoundPlayer | null>(null);
    const form = useForm({ concept: '', quantity: 1, unit_price: '' as number | '', method: 'cash' });
    useEffect(() => {
        if (open) {
            form.clearErrors();
            form.setData({ concept: '', quantity: 1, unit_price: '', method: methods[0]?.value ?? 'cash' });
            setPlayer(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    const total = (form.data.quantity || 0) * (form.data.unit_price || 0);
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.transform((d) => ({ ...d, unit_price: d.unit_price || 0, user_id: player?.id ?? null }));
                        form.post(route('admin.sales.store'), { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)) });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Venta de mesón</DialogTitle>
                        <DialogDescription>Paletas, pelotas, bebidas y todo lo que se vende en recepción.</DialogDescription>
                    </DialogHeader>
                    <Field label="Producto" error={form.errors.concept}>
                        <Input value={form.data.concept} onChange={(e) => form.setData('concept', e.target.value)} placeholder="¿Qué se vendió?" />
                        <div className="flex flex-wrap gap-1.5">
                            {QUICK_ITEMS.map((q) => (
                                <button
                                    key={q}
                                    type="button"
                                    onClick={() => form.setData('concept', q)}
                                    className={cn('rounded-full border px-2.5 py-1 text-xs font-medium transition', form.data.concept === q ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-accent')}
                                >
                                    {q}
                                </button>
                            ))}
                        </div>
                    </Field>
                    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                        <Field label="Cantidad" error={form.errors.quantity}>
                            <div className="flex h-10 items-center rounded-md border">
                                <button type="button" className="h-full w-9 text-lg text-muted-foreground hover:text-foreground" onClick={() => form.setData('quantity', Math.max(1, form.data.quantity - 1))}>
                                    −
                                </button>
                                <span className="tabular flex-1 text-center font-semibold">{form.data.quantity}</span>
                                <button type="button" className="h-full w-9 text-lg text-muted-foreground hover:text-foreground" onClick={() => form.setData('quantity', form.data.quantity + 1)}>
                                    +
                                </button>
                            </div>
                        </Field>
                        <Field label="Precio unitario" error={form.errors.unit_price}>
                            <MoneyInput value={form.data.unit_price} onChange={(v) => form.setData('unit_price', v)} />
                        </Field>
                    </div>
                    <Field label="Medio de pago" error={form.errors.method}>
                        <MethodPicker methods={methods} value={form.data.method} onChange={(v) => form.setData('method', v)} />
                    </Field>
                    <Field label="Jugador (opcional)">
                        <PlayerSearch value={player} onChange={setPlayer} />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.concept.trim()}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Cobrar {clp(total)}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
