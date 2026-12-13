import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

/** Tarjeta de cifra principal (KPI). `tone` colorea el ícono. */
export function StatCard({
    label,
    value,
    hint,
    icon: Icon,
    tone = 'primary',
    className,
    children,
}: {
    label: string;
    value: React.ReactNode;
    hint?: React.ReactNode;
    icon?: LucideIcon;
    tone?: 'primary' | 'ball' | 'success' | 'warning' | 'danger' | 'muted';
    className?: string;
    children?: React.ReactNode;
}) {
    const tones = {
        primary: 'bg-primary/10 text-primary',
        ball: 'bg-ball/25 text-lime-800 dark:text-ball',
        success: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
        warning: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
        danger: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
        muted: 'bg-muted text-muted-foreground',
    };
    return (
        <div className={cn('rounded-2xl border bg-card p-4 shadow-xs sm:p-5', className)}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</div>
                    <div className="tabular mt-1.5 truncate font-display text-2xl font-bold sm:text-[1.7rem]">{value}</div>
                </div>
                {Icon && (
                    <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
                        <Icon className="size-5" />
                    </div>
                )}
            </div>
            {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
            {children}
        </div>
    );
}
