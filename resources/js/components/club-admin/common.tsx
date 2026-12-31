import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { initials, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';
import { Link } from '@inertiajs/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const AVATAR_TONES = [
    'bg-sky-100 text-sky-700',
    'bg-emerald-100 text-emerald-700',
    'bg-amber-100 text-amber-800',
    'bg-violet-100 text-violet-700',
    'bg-rose-100 text-rose-700',
    'bg-lime-100 text-lime-800',
];

/** Foto de la persona o, si no tiene, sus iniciales con un color estable por id. */
export function Avatar({ id, name, photo, className }: { id: number; name: string; photo?: string | null; className?: string }) {
    if (photo) return <img src={photo} alt={name} loading="lazy" className={cn('size-10 shrink-0 rounded-full object-cover', className)} />;
    return (
        <span
            className={cn(
                'font-display dark:bg-muted dark:text-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                AVATAR_TONES[id % AVATAR_TONES.length],
                className,
            )}
        >
            {initials(name)}
        </span>
    );
}

export function Pagination<T>({ page }: { page: Paginated<T> }) {
    if (page.last_page <= 1) return null;
    const prev = page.links[0]?.url;
    const next = page.links[page.links.length - 1]?.url;
    return (
        <div className="mt-4 flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">
                {page.from}–{page.to} de {num(page.total)}
            </span>
            <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" disabled={!prev} asChild={!!prev}>
                    {prev ? (
                        <Link href={prev} preserveScroll preserveState>
                            <ChevronLeft /> Anterior
                        </Link>
                    ) : (
                        <span>
                            <ChevronLeft /> Anterior
                        </span>
                    )}
                </Button>
                <span className="tabular text-muted-foreground px-2">
                    {page.current_page} / {page.last_page}
                </span>
                <Button variant="outline" size="sm" disabled={!next} asChild={!!next}>
                    {next ? (
                        <Link href={next} preserveScroll preserveState>
                            Siguiente <ChevronRight />
                        </Link>
                    ) : (
                        <span>
                            Siguiente <ChevronRight />
                        </span>
                    )}
                </Button>
            </div>
        </div>
    );
}

/** Fila con texto y un interruptor; toda la fila es clicable. */
export function SwitchRow({
    label,
    hint,
    checked,
    onChange,
    className,
}: {
    label: React.ReactNode;
    hint?: React.ReactNode;
    checked: boolean;
    onChange: (v: boolean) => void;
    className?: string;
}) {
    return (
        <label className={cn('bg-background flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5', className)}>
            <span className="min-w-0">
                <span className="block text-sm font-medium">{label}</span>
                {hint && <span className="text-muted-foreground block text-xs">{hint}</span>}
            </span>
            <Switch checked={checked} onCheckedChange={onChange} />
        </label>
    );
}

/** Selector de opciones en forma de botones segmentados. */
export function Segmented<T extends string | number>({
    value,
    options,
    onChange,
    className,
}: {
    value: T;
    options: { value: T; label: React.ReactNode }[];
    onChange: (v: T) => void;
    className?: string;
}) {
    return (
        <div className={cn('bg-muted/50 inline-flex gap-1 rounded-lg border p-1', className)}>
            {options.map((o) => (
                <button
                    type="button"
                    key={String(o.value)}
                    onClick={() => onChange(o.value)}
                    className={cn(
                        'flex-1 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition',
                        value === o.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}
