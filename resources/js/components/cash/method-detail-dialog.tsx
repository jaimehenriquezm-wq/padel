import { MethodSwitch } from '@/components/reservations/payment-controls';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Payment } from '@/types';
import { router } from '@inertiajs/react';
import { ListChecks } from 'lucide-react';
import { useState } from 'react';

type CashPayment = Payment & { online: boolean };
export const SUMMARY = 'resumen';

/**
 * Detalle de los cobros del día por medio de pago (para revisar al cierre si algo se cobró con el medio equivocado)
 * y un resumen de la jornada: totales por medio y por concepto. El método de cada pago se corrige ahí mismo.
 */
export function MethodDetailDialog({
    open,
    initial,
    onOpenChange,
    payments,
    byMethod,
    methods,
    colors,
    dateLabel,
    canEdit,
}: {
    open: boolean;
    initial: string;
    onOpenChange: (v: boolean) => void;
    payments: CashPayment[];
    byMethod: Record<string, { label: string; amount: number }>;
    methods: Option[];
    colors: Record<string, string>;
    dateLabel: string;
    canEdit: boolean;
}) {
    const [tab, setTab] = useState(initial);
    const [busy, setBusy] = useState<number | null>(null);
    const paid = payments.filter((p) => p.status.value === 'paid');
    const used = Object.entries(byMethod).filter(([k, m]) => m.amount > 0 || paid.some((p) => p.method.value === k));
    const list = paid.filter((p) => p.method.value === tab).sort((a, b) => a.time.localeCompare(b.time));
    const total = paid.reduce((s, p) => s + p.amount, 0);
    const change = (p: CashPayment, method: string) => {
        setBusy(p.id);
        router.post(route('admin.payments.method', p.id), { method }, { preserveScroll: true, preserveState: true, onFinish: () => setBusy(null) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Cobros por medio de pago</DialogTitle>
                    <DialogDescription>
                        {dateLabel}. Revisa cada cobro y, si uno quedó con el medio equivocado, cámbialo tocando el medio.
                    </DialogDescription>
                </DialogHeader>

                <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                    <Chip active={tab === SUMMARY} onClick={() => setTab(SUMMARY)}>
                        <ListChecks className="size-3.5" /> Resumen
                    </Chip>
                    {used.map(([k, m]) => (
                        <Chip key={k} active={tab === k} onClick={() => setTab(k)}>
                            <span className={cn('size-2 rounded-full', colors[k] ?? 'bg-slate-400')} />
                            {m.label} · {clp(m.amount)}
                        </Chip>
                    ))}
                </div>

                {tab === SUMMARY ? (
                    <Summary paid={paid} used={used} total={total} colors={colors} />
                ) : list.length === 0 ? (
                    <p className="text-muted-foreground py-6 text-center text-sm">No quedan cobros con este medio.</p>
                ) : (
                    <div className="overflow-hidden rounded-xl border">
                        <ul className="divide-y">
                            {list.map((p) => (
                                <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                                    <span className="tabular w-11 shrink-0 text-sm font-semibold">{p.time}</span>
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-sm font-medium">{p.concept}</div>
                                        {p.payer && (
                                            <div className="truncate text-xs font-semibold text-sky-700 dark:text-sky-400">pagó {p.payer}</div>
                                        )}
                                        <div className="text-muted-foreground truncate text-xs">
                                            {[p.group, p.received_by && `recibió ${p.received_by}`].filter(Boolean).join(' · ')}
                                        </div>
                                    </div>
                                    <span className="text-xs">
                                        {canEdit && !p.online ? (
                                            <MethodSwitch
                                                value={p.method.value}
                                                methods={methods}
                                                busy={busy === p.id}
                                                onChange={(m) => change(p, m)}
                                            />
                                        ) : (
                                            p.method.label
                                        )}
                                    </span>
                                    <span className="tabular w-20 shrink-0 text-right font-bold">{clp(p.amount)}</span>
                                </li>
                            ))}
                        </ul>
                        <div className="bg-muted/50 flex justify-between px-3 py-2 text-sm font-semibold">
                            <span>
                                {list.length} {list.length === 1 ? 'cobro' : 'cobros'}
                            </span>
                            <span className="tabular">{clp(list.reduce((s, p) => s + p.amount, 0))}</span>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition',
                active ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
            )}
        >
            {children}
        </button>
    );
}

/** Resumen de la jornada: por medio (cantidad y total) y, dentro de cada uno, por concepto. */
function Summary({
    paid,
    used,
    total,
    colors,
}: {
    paid: CashPayment[];
    used: [string, { label: string; amount: number }][];
    total: number;
    colors: Record<string, string>;
}) {
    const groups = Array.from(new Set(paid.map((p) => p.group ?? 'Otros')));
    const cell = (method: string, group?: string) =>
        paid.filter((p) => p.method.value === method && (!group || (p.group ?? 'Otros') === group)).reduce((s, p) => s + p.amount, 0);
    return (
        <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
                <thead className="bg-muted/50 text-muted-foreground text-xs">
                    <tr>
                        <th className="px-3 py-2 text-left font-semibold">Medio</th>
                        <th className="px-3 py-2 text-right font-semibold">Cobros</th>
                        {groups.map((g) => (
                            <th key={g} className="px-3 py-2 text-right font-semibold">
                                {g}
                            </th>
                        ))}
                        <th className="px-3 py-2 text-right font-semibold">Total</th>
                    </tr>
                </thead>
                <tbody className="tabular divide-y">
                    {used.map(([k, m]) => (
                        <tr key={k}>
                            <td className="px-3 py-2 font-medium">
                                <span className="flex items-center gap-1.5">
                                    <span className={cn('size-2 rounded-full', colors[k] ?? 'bg-slate-400')} />
                                    {m.label}
                                </span>
                            </td>
                            <td className="px-3 py-2 text-right">{paid.filter((p) => p.method.value === k).length}</td>
                            {groups.map((g) => (
                                <td key={g} className="px-3 py-2 text-right">
                                    {cell(k, g) ? clp(cell(k, g)) : '–'}
                                </td>
                            ))}
                            <td className="px-3 py-2 text-right font-bold">{clp(cell(k))}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot className="bg-muted/50 tabular font-bold">
                    <tr>
                        <td className="px-3 py-2">Total</td>
                        <td className="px-3 py-2 text-right">{paid.length}</td>
                        {groups.map((g) => (
                            <td key={g} className="px-3 py-2 text-right">
                                {clp(paid.filter((p) => (p.group ?? 'Otros') === g).reduce((s, p) => s + p.amount, 0))}
                            </td>
                        ))}
                        <td className="px-3 py-2 text-right">{clp(total)}</td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}
