/** Formatos chilenos: pesos sin decimales y fechas en español. */
const clpFormatter = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const numberFormatter = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

export function clp(amount: number | null | undefined): string {
    return clpFormatter.format(Math.round(amount ?? 0));
}

/** $1,2 M / $350 mil, para gráficos y tarjetas compactas. */
export function clpShort(amount: number): string {
    const abs = Math.abs(amount);
    if (abs >= 1_000_000) return `$${numberFormatter.format(amount / 1_000_000)} M`;
    if (abs >= 1_000) return `$${numberFormatter.format(amount / 1_000)} mil`;
    return clp(amount);
}

export function num(n: number | null | undefined): string {
    return numberFormatter.format(n ?? 0);
}

export function pct(n: number | null | undefined): string {
    return `${numberFormatter.format(n ?? 0)}%`;
}

export function dateLabel(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
    const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
    return new Intl.DateTimeFormat('es-CL', opts).format(d);
}

export function todayIso(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysIso(iso: string, days: number): string {
    const d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "08:30" → minutos desde medianoche */
export function toMinutes(hhmm: string): number {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
}

export function fromMinutes(min: number): string {
    return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function initials(name: string): string {
    return name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join('');
}

/** «sábado 19 de diciembre» → «Sábado 19 de diciembre» (sin poner en mayúscula cada palabra). */
export function ucfirst(text: string | null | undefined): string {
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/** «puntos dobles», «150 % de los puntos»… según el multiplicador de ranking de un torneo. */
export function multiplierLabel(percent: number): string {
    if (percent === 200) return 'puntos dobles';
    if (percent === 300) return 'puntos triples';
    return `${percent} % de los puntos`;
}
