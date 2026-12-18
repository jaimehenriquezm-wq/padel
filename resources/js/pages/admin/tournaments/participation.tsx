import { EmptyState } from '@/components/padel/empty-state';
import { NativeSelect } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import type { Options } from '@/components/tournament-admin/types';
import { Button } from '@/components/ui/button';
import AdminLayout from '@/layouts/admin-layout';
import { dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link, router } from '@inertiajs/react';
import { ArrowLeft, ChevronDown, Download, Search, Users } from 'lucide-react';
import { useState } from 'react';

type Row = {
    user_id: number;
    name: string | null;
    phone: string | null;
    total: number;
    by_type: Record<string, number>;
    events: { name: string; slug: string; type: string; date: string }[];
};

interface Props {
    rows: Row[];
    year: number;
    type: string | null;
    years: number[];
    types: Options;
}

/** Quiénes participaron en los eventos del año: para premiar a los que más juegan. */
export default function Participation({ rows, year, type, years, types }: Props) {
    const [q, setQ] = useState('');
    const [open, setOpen] = useState<number | null>(null);
    const go = (params: { anio?: number; tipo?: string | null }) => {
        const data = { anio: year, tipo: type, ...params };
        router.get(
            route('admin.tournaments.participation'),
            Object.fromEntries(Object.entries(data).filter(([, v]) => v)) as Record<string, string>,
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };
    const shown = q.trim() ? rows.filter((r) => r.name?.toLowerCase().includes(q.trim().toLowerCase())) : rows;
    const usedTypes = Object.keys(types).filter((t) => rows.some((r) => r.by_type[t]));

    const download = () => {
        const head = ['Posición', 'Jugador', 'Teléfono', 'Eventos', ...usedTypes.map((t) => types[t]), 'Detalle'];
        const lines = rows.map((r, i) => [
            i + 1,
            r.name ?? '',
            r.phone ?? '',
            r.total,
            ...usedTypes.map((t) => r.by_type[t] ?? 0),
            r.events.map((e) => e.name).join(' | '),
        ]);
        const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
        a.download = `participacion-${year}${type ? `-${type}` : ''}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    return (
        <AdminLayout title="Participación">
            <Link
                href={route('admin.tournaments.index')}
                className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-sm font-medium"
            >
                <ArrowLeft className="size-4" /> Torneos
            </Link>
            <PageHeader
                eyebrow="Competencias"
                title={`Participación ${year}`}
                description="Quiénes jugaron torneos, americanos e interclubes en el año, de más a menos eventos. Sirve para premiar a los que más participan."
                actions={
                    rows.length > 0 && (
                        <Button variant="outline" onClick={download}>
                            <Download /> Descargar
                        </Button>
                    )
                }
            />

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                <NativeSelect value={year} onChange={(e) => go({ anio: Number(e.target.value) })} className="sm:w-32">
                    {years.map((y) => (
                        <option key={y} value={y}>
                            {y}
                        </option>
                    ))}
                </NativeSelect>
                <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
                    {[['', 'Todos los eventos'] as [string, string], ...Object.entries(types)].map(([v, label]) => (
                        <button
                            key={v}
                            type="button"
                            onClick={() => go({ tipo: v || null })}
                            className={cn(
                                'shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                                (type ?? '') === v ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary/40',
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <div className="relative sm:ml-auto sm:w-64">
                    <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Buscar jugador…"
                        className="bg-card focus-visible:ring-ring h-10 w-full rounded-full border pr-4 pl-9 text-sm focus-visible:ring-2 focus-visible:outline-none"
                    />
                </div>
            </div>

            {rows.length === 0 ? (
                <EmptyState
                    className="mt-6"
                    icon={Users}
                    title="Sin participantes en este año"
                    description="Aquí aparecen los jugadores inscritos en los eventos del año (sin contar los retirados ni la lista de espera)."
                />
            ) : (
                <div className="bg-card mt-4 overflow-hidden rounded-2xl border shadow-xs">
                    <table className="tabular w-full text-sm">
                        <thead>
                            <tr className="bg-muted/50 text-muted-foreground border-b text-[11px] tracking-wide uppercase">
                                <th className="w-12 py-2.5 pl-4 text-left">#</th>
                                <th className="py-2.5 text-left">Jugador</th>
                                {usedTypes.map((t) => (
                                    <th key={t} className="hidden w-24 py-2.5 text-center md:table-cell">
                                        {types[t]}
                                    </th>
                                ))}
                                <th className="w-24 py-2.5 pr-4 text-right">Eventos</th>
                            </tr>
                        </thead>
                        <tbody>
                            {shown.map((r) => {
                                const position = rows.findIndex((x) => x.total === r.total) + 1;
                                const isOpen = open === r.user_id;
                                return (
                                    <tr key={r.user_id} className="border-b align-top last:border-0">
                                        <td className="text-muted-foreground py-3 pl-4 font-semibold">{position}</td>
                                        <td className="max-w-0 py-3">
                                            <button
                                                type="button"
                                                onClick={() => setOpen(isOpen ? null : r.user_id)}
                                                className="flex max-w-full items-center gap-1 text-left font-semibold hover:underline"
                                            >
                                                <span className="truncate">{r.name}</span>
                                                <ChevronDown className={cn('size-4 shrink-0 transition', isOpen && 'rotate-180')} />
                                            </button>
                                            {isOpen && (
                                                <ul className="text-muted-foreground mt-1.5 grid gap-0.5 text-xs">
                                                    {r.events.map((e) => (
                                                        <li key={e.slug}>
                                                            <Link
                                                                href={route('admin.tournaments.show', { tournament: e.slug })}
                                                                className="hover:underline"
                                                            >
                                                                {dateLabel(e.date, { day: 'numeric', month: 'short' })} · {e.name}
                                                            </Link>{' '}
                                                            <span className="opacity-70">({types[e.type] ?? e.type})</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </td>
                                        {usedTypes.map((t) => (
                                            <td key={t} className="text-muted-foreground hidden py-3 text-center md:table-cell">
                                                {r.by_type[t] ?? '—'}
                                            </td>
                                        ))}
                                        <td className="font-display py-3 pr-4 text-right text-base font-extrabold">{r.total}</td>
                                    </tr>
                                );
                            })}
                            {shown.length === 0 && (
                                <tr>
                                    <td colSpan={3 + usedTypes.length} className="text-muted-foreground py-8 text-center">
                                        Nadie coincide con «{q}».
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </AdminLayout>
    );
}
