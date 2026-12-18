import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCan } from '@/layouts/admin-layout';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Registration, Tournament, UserBrief } from '@/types';
import { Banknote, Download, MessageCircle, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PayDialog } from './registrations-panel';
import { ACTIVE_REG, type CategoryData } from './types';

type Filter = 'owed' | 'paid' | 'all';

/** Número chileno para wa.me: 9 dígitos → 569…; con código de país se deja tal cual. */
function waNumber(phone: string | null | undefined): string | null {
    const d = (phone ?? '').replace(/\D+/g, '');
    if (d.length < 8) return null;
    if (d.length === 9 && d.startsWith('9')) return '56' + d;
    if (d.length === 8) return '569' + d;
    return d;
}

/**
 * Planilla de pagos del torneo: todas las parejas de todas las categorías, quién pagó y quién debe.
 * Se cobra desde aquí mismo y se puede recordar el pago por WhatsApp o descargar la planilla.
 */
export function PaymentsDialog({
    open,
    onOpenChange,
    tournament,
    categories,
    methods,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    categories: CategoryData[];
    methods: Option[];
}) {
    const can = useCan();
    const [filter, setFilter] = useState<Filter>('owed');
    const [q, setQ] = useState('');
    const [paying, setPaying] = useState<Registration | null>(null);

    const rows = useMemo(
        () =>
            categories.flatMap((c) => c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).map((r) => ({ reg: r, category: c.name }))),
        [categories],
    );
    const total = rows.reduce((s, r) => s + r.reg.price, 0);
    const paid = rows.reduce((s, r) => s + r.reg.paid, 0);
    const owed = rows.reduce((s, r) => s + Math.max(r.reg.balance, 0), 0);
    const owedCount = rows.filter((r) => r.reg.balance > 0).length;

    const needle = q.trim().toLowerCase();
    const visible = rows.filter(
        ({ reg, category }) =>
            (filter === 'all' || (filter === 'owed' ? reg.balance > 0 : reg.balance <= 0)) &&
            (!needle || `${reg.full_name} ${category}`.toLowerCase().includes(needle)),
    );

    const reminder = (p: UserBrief, reg: Registration, category: string) => {
        const n = waNumber(p.phone);
        if (!n) return null;
        const text =
            `Hola ${p.name.split(' ')[0]}, te escribimos de ${tournament.name}. ` +
            `Tienen pendiente ${clp(reg.balance)} de la inscripción en ${category}.` +
            (tournament.payment_info ? ` Cómo pagar: ${tournament.payment_info}` : '') +
            ' ¡Gracias!';
        return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
    };

    const download = () => {
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
        const lines = [
            ['Categoría', 'Jugador 1', 'Teléfono 1', 'Jugador 2', 'Teléfono 2', 'Valor', 'Pagado', 'Saldo', 'Estado'].map(esc).join(';'),
            ...rows.map(({ reg, category }) =>
                [
                    category,
                    reg.player1?.name ?? '',
                    reg.player1?.phone ?? '',
                    reg.player2?.name ?? (reg.looking_for_partner ? 'Busca pareja' : ''),
                    reg.player2?.phone ?? '',
                    reg.price,
                    reg.paid,
                    Math.max(reg.balance, 0),
                    reg.balance > 0 ? (reg.paid > 0 ? 'Abonado' : 'Por pagar') : 'Pagado',
                ]
                    .map(esc)
                    .join(';'),
            ),
        ];
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `pagos-${tournament.slug}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="font-display text-xl">Pagos de inscripciones</DialogTitle>
                        <DialogDescription>
                            Quién pagó y quién debe en todas las categorías. Cobra desde aquí o recuérdales por WhatsApp.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-3 gap-2">
                        <Stat label="Total inscripciones" value={clp(total)} />
                        <Stat label="Pagado" value={clp(paid)} tone="good" />
                        <Stat
                            label={`Por cobrar · ${owedCount} ${owedCount === 1 ? 'pareja' : 'parejas'}`}
                            value={clp(owed)}
                            tone={owed > 0 ? 'bad' : undefined}
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="bg-muted inline-flex rounded-full p-1 text-sm">
                            {(
                                [
                                    ['owed', 'Por cobrar'],
                                    ['paid', 'Pagados'],
                                    ['all', 'Todos'],
                                ] as [Filter, string][]
                            ).map(([k, label]) => (
                                <button
                                    key={k}
                                    type="button"
                                    onClick={() => setFilter(k)}
                                    className={cn(
                                        'rounded-full px-3 py-1 font-semibold',
                                        filter === k ? 'bg-background shadow-sm' : 'text-muted-foreground',
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <div className="relative min-w-40 flex-1">
                            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar jugador…" className="pl-9" />
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={download} disabled={!rows.length}>
                            <Download /> Descargar planilla
                        </Button>
                    </div>

                    <div className="divide-y rounded-2xl border">
                        {visible.length === 0 && (
                            <div className="text-muted-foreground p-6 text-center text-sm">
                                {rows.length > 0 && total === 0
                                    ? 'Este torneo no tiene valor de inscripción: no hay nada que cobrar.'
                                    : filter === 'owed' && rows.length
                                      ? '¡Nadie debe! Todas las inscripciones están pagadas.'
                                      : 'No hay inscripciones para mostrar.'}
                            </div>
                        )}
                        {visible.map(({ reg, category }) => {
                            const players = [reg.player1, reg.player2].filter(Boolean) as UserBrief[];
                            return (
                                <div key={reg.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{category}</div>
                                        <div className="font-semibold">{reg.full_name || reg.name}</div>
                                        <div className="text-muted-foreground text-xs">
                                            {players
                                                .map((p) => p.phone)
                                                .filter(Boolean)
                                                .join(' · ') || 'Sin teléfono'}
                                        </div>
                                    </div>
                                    <div className="text-right text-sm">
                                        <div className="tabular font-bold">
                                            {reg.balance > 0 ? (
                                                <span className="text-rose-600">Debe {clp(reg.balance)}</span>
                                            ) : (
                                                <span className="text-emerald-600">Pagado</span>
                                            )}
                                        </div>
                                        <div className="text-muted-foreground tabular text-xs">
                                            {clp(reg.paid)} de {clp(reg.price)}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {reg.balance > 0 &&
                                            players.map((p) => {
                                                const href = reminder(p, reg, category);
                                                return href ? (
                                                    <Button key={p.id} asChild size="sm" variant="ghost" className="h-8 px-2 text-[#128C7E]">
                                                        <a href={href} target="_blank" rel="noreferrer" title={`Recordar a ${p.name} por WhatsApp`}>
                                                            <MessageCircle /> <span className="hidden sm:inline">{p.short}</span>
                                                        </a>
                                                    </Button>
                                                ) : null;
                                            })}
                                        {reg.balance > 0 && can('payments.collect') && (
                                            <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={() => setPaying(reg)}>
                                                <Banknote /> Cobrar
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </DialogContent>
            </Dialog>
            <PayDialog reg={paying} onClose={() => setPaying(null)} methods={methods} />
        </>
    );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
    return (
        <div className="bg-muted/40 rounded-2xl border p-3">
            <div className="text-muted-foreground text-xs font-semibold">{label}</div>
            <div
                className={cn(
                    'font-display tabular mt-0.5 text-lg font-bold',
                    tone === 'good' && 'text-emerald-600',
                    tone === 'bad' && 'text-rose-600',
                )}
            >
                {value}
            </div>
        </div>
    );
}
