import { describeUnavailability, shortDay } from '@/components/padel/unavailability-editor';
import { dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Unavailability } from '@/types';
import { Lock, X } from 'lucide-react';

const NOON = '12:00';
const HALVES = [
    { key: 'am', label: 'No puedo AM', hint: 'antes de 12:00', from: null, to: NOON },
    { key: 'pm', label: 'No puedo PM', hint: 'desde 12:00', from: NOON, to: null },
] as const;

const isHalf = (u: Unavailability) => HALVES.some((h) => h.from === u.from && h.to === u.to);

/** ¿La restricción llega más allá del momento en que el torneo las bloquea? (igual que AvailabilityService::normalizeForPlayer) */
export function isLocked(u: Unavailability, until?: string | null): boolean {
    if (!until) return false;
    return `${u.date}T${u.to ?? '24:00'}` > until;
}

/** «Desde el sáb 30 a las 12:00 no se aceptan restricciones.» */
export function LockNote({ until }: { until?: string | null }) {
    if (!until) return null;
    return (
        <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="mt-0.5 size-3 shrink-0" />
            <span>
                Desde el {shortDay(until.slice(0, 10))} a las {until.slice(11, 16)} no se aceptan restricciones: hay que estar disponible.
            </span>
        </p>
    );
}

/** Restricciones en modo simple: por cada día, «no puedo AM» o «no puedo PM» (una sola). */
export function SimpleUnavailability({
    days,
    until,
    value,
    onChange,
}: {
    days: string[];
    until?: string | null;
    value: Unavailability[];
    onChange: (v: Unavailability[]) => void;
}) {
    return (
        <div className="grid gap-2">
            {days.map((d) => {
                const items = value.filter((u) => u.date === d);
                // Horarios que no son AM/PM: los puso el club; se conservan hasta que el jugador los quite.
                const agreed = items.filter((u) => !isHalf(u));
                const locked = HALVES.every((h) => isLocked({ date: d, from: h.from, to: h.to }, until));
                return (
                    <div key={d} className={cn('flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3', locked && 'bg-muted/40')}>
                        <div className="text-sm font-semibold first-letter:uppercase">
                            {dateLabel(d, { weekday: 'long', day: 'numeric', month: 'short' })}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {agreed.map((u, k) => (
                                <button
                                    key={k}
                                    type="button"
                                    onClick={() => onChange(value.filter((x) => x !== u))}
                                    className="inline-flex items-center gap-1 rounded-full border border-rose-500 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
                                    aria-label="Quitar horario acordado con el club"
                                >
                                    {describeUnavailability([u])} <X className="size-3" />
                                </button>
                            ))}
                            {agreed.length === 0 &&
                                (locked ? (
                                    <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                                        <Lock className="size-3" /> Sin restricciones
                                    </span>
                                ) : (
                                    HALVES.map((h) => {
                                        const item = { date: d, from: h.from, to: h.to };
                                        const on = items.some((u) => u.from === h.from && u.to === h.to);
                                        const off = !on && isLocked(item, until);
                                        return (
                                            <button
                                                key={h.key}
                                                type="button"
                                                disabled={off}
                                                aria-pressed={on}
                                                onClick={() => onChange([...value.filter((u) => u.date !== d), ...(on ? [] : [item])])}
                                                className={cn(
                                                    'rounded-full border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:line-through disabled:opacity-40',
                                                    on
                                                        ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                                        : 'enabled:hover:border-rose-400/50',
                                                )}
                                            >
                                                {on && '✕ '}
                                                {h.label}
                                                <span className="text-muted-foreground font-normal"> · {h.hint}</span>
                                            </button>
                                        );
                                    })
                                ))}
                        </div>
                    </div>
                );
            })}
            <LockNote until={until} />
        </div>
    );
}
