import { Button } from '@/components/ui/button';
import { addDaysIso, dateLabel, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import { CalendarDays, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

export function periodPresets(): { key: string; label: string; from: string; to: string }[] {
    const today = todayIso();
    const [y, m] = today.split('-').map(Number);
    const pad = (n: number) => String(n).padStart(2, '0');
    const monthStart = `${y}-${pad(m)}-01`;
    const prevStart = m === 1 ? `${y - 1}-12-01` : `${y}-${pad(m - 1)}-01`;
    return [
        { key: '7', label: '7 días', from: addDaysIso(today, -6), to: today },
        { key: '30', label: '30 días', from: addDaysIso(today, -29), to: today },
        { key: 'month', label: 'Este mes', from: monthStart, to: today },
        { key: 'prev', label: 'Mes anterior', from: prevStart, to: addDaysIso(monthStart, -1) },
        { key: 'year', label: 'Este año', from: `${y}-01-01`, to: today },
    ];
}

export const longDate = (iso: string) => dateLabel(iso, { day: 'numeric', month: 'short', year: 'numeric' });

export function daysBetween(from: string, to: string): number {
    return Math.round((new Date(to + 'T12:00:00').getTime() - new Date(from + 'T12:00:00').getTime()) / 86400000) + 1;
}

/** Selector de período (atajos + rango libre) que recarga la página con ?desde=&hasta=. */
export function PeriodPicker({ from, to, routeName, onLoading }: { from: string; to: string; routeName: string; onLoading?: (v: boolean) => void }) {
    const [desde, setDesde] = useState(from);
    const [hasta, setHasta] = useState(to);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        setDesde(from);
        setHasta(to);
    }, [from, to]);

    const setBusy = (v: boolean) => {
        setLoading(v);
        onLoading?.(v);
    };
    const go = (f: string, t: string) =>
        router.get(
            route(routeName),
            { desde: f, hasta: t },
            { preserveState: true, preserveScroll: true, replace: true, onStart: () => setBusy(true), onFinish: () => setBusy(false) },
        );

    const list = periodPresets();
    const active = list.find((p) => p.from === from && p.to === to)?.key;
    const inputCls =
        'h-9 rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

    return (
        <div className="bg-card flex flex-col gap-3 rounded-2xl border p-3 shadow-xs lg:flex-row lg:items-center">
            <div className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto px-1">
                {list.map((p) => (
                    <button
                        key={p.key}
                        onClick={() => go(p.from, p.to)}
                        className={cn(
                            'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors',
                            active === p.key
                                ? 'bg-court dark:bg-primary dark:text-primary-foreground text-white'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                    >
                        {p.label}
                    </button>
                ))}
            </div>
            <form
                className="flex flex-wrap items-center gap-2 lg:ml-auto"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (desde && hasta) go(desde <= hasta ? desde : hasta, desde <= hasta ? hasta : desde);
                }}
            >
                <CalendarDays className="text-muted-foreground hidden size-4 sm:block" />
                <input type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} className={inputCls} aria-label="Desde" />
                <span className="text-muted-foreground text-sm">al</span>
                <input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} className={inputCls} aria-label="Hasta" />
                <Button type="submit" size="sm" variant={desde !== from || hasta !== to ? 'default' : 'secondary'} disabled={loading}>
                    {loading ? <LoaderCircle className="animate-spin" /> : null}
                    Aplicar
                </Button>
            </form>
        </div>
    );
}
