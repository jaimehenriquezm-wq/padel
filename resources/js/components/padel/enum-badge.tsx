import { cn } from '@/lib/utils';
import type { EnumValue } from '@/types';

const tones: Record<string, string> = {
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300',
    danger: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-300',
    warning: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-500/10 dark:text-amber-300',
    info: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300',
    primary: 'bg-primary/10 text-primary ring-primary/25',
    gray: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-500/15 dark:text-slate-300',
    ball: 'bg-ball text-ball-foreground ring-ball/40',
};

export function toneClass(color: string | undefined) {
    return tones[color ?? 'gray'] ?? tones.gray;
}

/** Píldora de estado: recibe un enum serializado ({value,label,color}) o un tono y texto. */
export function EnumBadge({
    value,
    tone,
    children,
    className,
}: {
    value?: EnumValue | null;
    tone?: string;
    children?: React.ReactNode;
    className?: string;
}) {
    if (!value && !children) return null;
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
                toneClass(tone ?? value?.color),
                className,
            )}
        >
            {children ?? value?.label}
        </span>
    );
}

export function LiveBadge({ className, label = 'En vivo' }: { className?: string; label?: string }) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase',
                className,
            )}
        >
            <span className="live-dot relative inline-block size-1.5 rounded-full bg-white" />
            {label}
        </span>
    );
}
