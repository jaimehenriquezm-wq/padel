import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCan } from '@/layouts/admin-layout';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Registration, Tournament, UserBrief } from '@/types';
import { Link } from '@inertiajs/react';
import { Download, Search } from 'lucide-react';
import { useState } from 'react';
import { ACTIVE_REG, type CategoryData } from './types';

const LISTED = [...ACTIVE_REG, 'waitlist'];

function payment(r: Registration): string {
    if (r.price === 0) return 'Sin costo';
    if (r.balance <= 0) return 'Pagado';
    return r.paid > 0 ? `Abonó ${clp(r.paid)}` : 'Por pagar';
}

/** Quiénes están inscritos en el torneo: una tabla por categoría, con contacto y estado de pago. */
export function RegistrantsDialog({
    open,
    onOpenChange,
    tournament,
    categories,
    playerCategories,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    categories: CategoryData[];
    playerCategories: Record<string, string | null>;
}) {
    const can = useCan();
    const [only, setOnly] = useState<number | null>(null);
    const [q, setQ] = useState('');
    const needle = q.trim().toLowerCase();

    const all = categories.map((c) => ({ category: c, regs: c.registrations.filter((r) => LISTED.includes(r.status.value)) }));
    const total = all.reduce((s, g) => s + g.regs.length, 0);
    const groups = all
        .filter((g) => only === null || g.category.id === only)
        .map((g) => ({
            ...g,
            regs: g.regs.filter(
                (r) =>
                    !needle || [r.player1, r.player2].some((p) => p && `${p.name} ${p.email ?? ''} ${p.phone ?? ''}`.toLowerCase().includes(needle)),
            ),
        }))
        .filter((g) => !needle || g.regs.length > 0);

    const download = () => {
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
        const person = (p: UserBrief | null | undefined) => [p?.name ?? '', p ? (playerCategories[p.id] ?? '') : '', p?.phone ?? '', p?.email ?? ''];
        const rows = [
            [
                'Categoría',
                ...['Jugador 1', 'Categoría 1', 'Teléfono 1', 'Correo 1'],
                ...['Jugador 2', 'Categoría 2', 'Teléfono 2', 'Correo 2'],
                ...['Estado', 'Pago', 'Inscrito el'],
            ],
            ...all.flatMap((g) =>
                g.regs.map((r) => [
                    g.category.name,
                    ...person(r.player1),
                    ...(r.player2 ? person(r.player2) : [r.looking_for_partner ? 'Busca pareja' : '', '', '', '']),
                    r.status.label,
                    payment(r),
                    r.created_at,
                ]),
            ),
        ];
        const blob = new Blob(['﻿' + rows.map((l) => l.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `inscritos-${tournament.slug}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    const player = (p: UserBrief) => (
        <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2">
                {can('members.view') ? (
                    <Link href={route('admin.members.show', p.id)} className="font-semibold hover:underline">
                        {p.name}
                    </Link>
                ) : (
                    <span className="font-semibold">{p.name}</span>
                )}
                <span className="text-muted-foreground text-xs">{playerCategories[p.id] ?? 'Sin categoría'}</span>
            </div>
            <div className="text-muted-foreground text-xs break-words">{[p.phone, p.email].filter(Boolean).join(' · ')}</div>
        </div>
    );

    const chip = (key: number | null, label: string, count: number) => (
        <button
            key={key ?? 'all'}
            type="button"
            onClick={() => setOnly(key)}
            className={cn(
                'rounded-full border px-3 py-1 text-sm font-semibold',
                only === key ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground hover:border-primary/50',
            )}
        >
            {label} <span className="tabular">{count}</span>
        </button>
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Inscritos</DialogTitle>
                    <DialogDescription>Quiénes están inscritos en cada categoría. Toca un nombre para abrir su ficha.</DialogDescription>
                </DialogHeader>

                <div className="flex flex-wrap gap-2">
                    {chip(null, 'Todas', total)}
                    {all.map((g) => chip(g.category.id, g.category.name, g.regs.length))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-40 flex-1">
                        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar jugador…" className="pl-9" />
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={download} disabled={!total}>
                        <Download /> Descargar planilla
                    </Button>
                </div>

                {groups.length === 0 && <p className="text-muted-foreground p-6 text-center text-sm">Nadie coincide con la búsqueda.</p>}
                {groups.map(({ category: c, regs }) => (
                    <section key={c.id} className="min-w-0">
                        <h3 className="font-display mb-2 font-bold">
                            {c.name} <span className="text-muted-foreground text-sm font-normal">· {regs.length}</span>
                        </h3>
                        {regs.length === 0 ? (
                            <p className="text-muted-foreground rounded-2xl border border-dashed p-3 text-sm">Todavía no hay inscritos.</p>
                        ) : (
                            <div className="overflow-x-auto rounded-2xl border">
                                <table className="w-full min-w-[40rem] text-left text-sm">
                                    <thead className="text-muted-foreground bg-muted/50 text-xs">
                                        <tr>
                                            <th className="w-8 p-2.5">#</th>
                                            <th className="p-2.5">{c.is_individual ? 'Jugador' : 'Jugador 1'}</th>
                                            {!c.is_individual && <th className="p-2.5">Jugador 2</th>}
                                            <th className="p-2.5">Estado</th>
                                            <th className="p-2.5">Pago</th>
                                            <th className="p-2.5">Inscrito el</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {regs.map((r, i) => (
                                            <tr key={r.id} className="align-top">
                                                <td className="tabular text-muted-foreground p-2.5">{i + 1}</td>
                                                <td className="p-2.5">{r.player1 && player(r.player1)}</td>
                                                {!c.is_individual && (
                                                    <td className="p-2.5">
                                                        {r.player2 ? player(r.player2) : <span className="text-muted-foreground">Busca pareja</span>}
                                                    </td>
                                                )}
                                                <td className="p-2.5">{r.status.label}</td>
                                                <td className={cn('p-2.5', r.balance > 0 && 'text-destructive font-semibold')}>{payment(r)}</td>
                                                <td className="tabular p-2.5">{r.created_at}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                ))}
            </DialogContent>
        </Dialog>
    );
}
