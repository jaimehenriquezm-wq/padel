import { addDaysIso, dateLabel } from '@/lib/format';
import { useEffect, useState } from 'react';

/* ─── Paleta categórica (validada: claro sobre blanco, oscuro sobre la tarjeta) ── */

export const SERIES_LIGHT = ['#0a77ae', '#e07b12', '#8a5bd1', '#5f8a0a', '#d63c6f'];
export const SERIES_DARK = ['#2a9fd8', '#d97a22', '#9a76e0', '#7fae1c', '#e0567f'];

export function useIsDark() {
    const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const el = document.documentElement;
        const obs = new MutationObserver(() => setDark(el.classList.contains('dark')));
        obs.observe(el, { attributes: true, attributeFilter: ['class'] });
        return () => obs.disconnect();
    }, []);
    return dark;
}

export function useSeries() {
    const dark = useIsDark();
    const base = dark ? SERIES_DARK : SERIES_LIGHT;
    // Más de 5 series: se repite con la misma paleta (en la práctica, clubes de ≤ 5 canchas).
    return (i: number) => base[i % base.length];
}

export const tooltipStyle = {
    contentStyle: {
        borderRadius: 12,
        border: '1px solid var(--border)',
        background: 'var(--popover)',
        color: 'var(--popover-foreground)',
        fontSize: 12,
        boxShadow: '0 8px 24px rgb(0 0 0 / 0.08)',
    },
    labelStyle: { fontWeight: 700, marginBottom: 4 },
    cursor: { fill: 'var(--muted)', opacity: 0.6 },
};
export const axis = { tickLine: false, axisLine: false, fontSize: 11, stroke: 'var(--muted-foreground)' } as const;

/** Con muchos días, agrupa por semana o mes para que el gráfico se pueda leer. */
export function bucketize<T extends { date: string }>(rows: T[], keys: string[], labelOf: (r: T) => string): Record<string, string | number>[] {
    const n = rows.length;
    const mode = n <= 45 ? 'day' : n <= 180 ? 'week' : 'month';
    if (mode === 'day')
        return rows.map((r) => ({ label: labelOf(r), ...Object.fromEntries(keys.map((k) => [k, Number((r as Record<string, unknown>)[k] ?? 0)])) }));
    const out = new Map<string, Record<string, string | number>>();
    rows.forEach((r) => {
        const d = new Date(r.date + 'T12:00:00');
        let key: string;
        let label: string;
        if (mode === 'week') {
            const monday = addDaysIso(r.date, -((d.getDay() + 6) % 7));
            key = monday;
            label = `Sem. ${dateLabel(monday, { day: 'numeric', month: 'short' })}`;
        } else {
            key = r.date.slice(0, 7);
            label = dateLabel(r.date, { month: 'short', year: '2-digit' });
        }
        const acc = out.get(key) ?? { label, ...Object.fromEntries(keys.map((k) => [k, 0])) };
        keys.forEach((k) => (acc[k] = Number(acc[k]) + Number((r as Record<string, unknown>)[k] ?? 0)));
        out.set(key, acc);
    });
    return Array.from(out.values());
}
