import { Input } from '@/components/ui/input';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

/** Máximo que se puede elegir de un producto: lo que queda en stock (o 99 si no lleva stock). */
export const maxQty = (p: PickerProduct | null | undefined) => (p?.stock != null ? Math.max(0, Math.min(99, p.stock)) : 99);

export type PickerProduct = { id: number; name: string; price?: number | null; stock?: number | null; hint?: string | null };

/** Sin tildes ni mayúsculas, para que «cafe» encuentre «Café». */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Selector de producto con búsqueda en el mismo cuadro: se escribe y la lista se filtra al tiro.
 * Flechas y Enter para elegir; Esc cierra. Los agotados se ven pero no se pueden elegir.
 */
export function ProductPicker({
    products,
    value,
    onChange,
    placeholder = 'Buscar producto…',
    autoFocus,
    showPrice = true,
    allowSoldOut = false,
    className,
}: {
    products: PickerProduct[];
    value: number | null;
    onChange: (id: number | null) => void;
    placeholder?: string;
    autoFocus?: boolean;
    showPrice?: boolean;
    allowSoldOut?: boolean;
    className?: string;
}) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(!!autoFocus);
    const [active, setActive] = useState(0);
    const input = useRef<HTMLInputElement>(null);
    const selected = products.find((p) => p.id === value) ?? null;
    const soldOut = (p: PickerProduct) => !allowSoldOut && p.stock !== null && p.stock !== undefined && p.stock <= 0;
    const list = useMemo(() => {
        const words = fold(query).split(/\s+/).filter(Boolean);
        return products.filter((p) => words.every((w) => fold(p.name).includes(w)));
    }, [products, query]);

    const pick = (p: PickerProduct) => {
        if (soldOut(p)) return;
        onChange(p.id);
        setQuery('');
        setOpen(false);
    };

    if (selected) {
        return (
            <div className={cn('bg-accent/40 flex min-h-10 items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm', className)}>
                <span className="min-w-0">
                    <span className="block truncate font-medium">{selected.name}</span>
                    {(showPrice || selected.hint) && (
                        <span className="text-muted-foreground block text-xs">
                            {showPrice && selected.price != null && clp(selected.price)}
                            {selected.stock != null && ` · quedan ${selected.stock}`}
                            {selected.hint && ` · ${selected.hint}`}
                        </span>
                    )}
                </span>
                <button
                    type="button"
                    onClick={() => {
                        onChange(null);
                        setOpen(true);
                        setTimeout(() => input.current?.focus(), 0);
                    }}
                    className="text-muted-foreground hover:text-foreground shrink-0"
                    aria-label="Cambiar producto"
                >
                    <X className="size-4" />
                </button>
            </div>
        );
    }

    return (
        <div className={cn('min-w-0', className)}>
            <div className="relative">
                <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                    ref={input}
                    value={query}
                    autoFocus={autoFocus}
                    placeholder={placeholder}
                    className="pl-9"
                    role="combobox"
                    aria-expanded={open}
                    onFocus={() => setOpen(true)}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setActive(0);
                        setOpen(true);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setOpen(true);
                            setActive((a) => Math.min(a + 1, list.length - 1));
                        } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setActive((a) => Math.max(a - 1, 0));
                        } else if (e.key === 'Enter' && open && list[active]) {
                            e.preventDefault();
                            pick(list[active]);
                        } else if (e.key === 'Escape' && open) {
                            e.stopPropagation();
                            setOpen(false);
                        }
                    }}
                />
            </div>
            {open && (
                <ul role="listbox" className="bg-popover mt-1 max-h-52 overflow-y-auto rounded-md border p-1 shadow-sm">
                    {list.length === 0 && <li className="text-muted-foreground px-2 py-2 text-sm">No hay productos con «{query}».</li>}
                    {list.map((p, i) => (
                        <li key={p.id} role="option" aria-selected={i === active} aria-disabled={soldOut(p)}>
                            <button
                                type="button"
                                disabled={soldOut(p)}
                                onMouseEnter={() => setActive(i)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pick(p)}
                                className={cn(
                                    'flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-sm',
                                    i === active && !soldOut(p) && 'bg-accent',
                                    soldOut(p) && 'text-muted-foreground cursor-not-allowed',
                                )}
                            >
                                <span className="min-w-0 truncate font-medium">{p.name}</span>
                                <span className="text-muted-foreground tabular flex shrink-0 items-center gap-2 text-xs">
                                    {showPrice && p.price != null && <span>{clp(p.price)}</span>}
                                    {p.hint && <span>{p.hint}</span>}
                                    {p.stock != null && (
                                        <span
                                            className={cn(
                                                'rounded-full px-1.5 py-0.5 font-semibold',
                                                p.stock <= 0
                                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                                    : p.stock <= 3
                                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200'
                                                      : 'bg-muted',
                                            )}
                                        >
                                            {p.stock <= 0 ? 'Agotado' : `Quedan ${p.stock}`}
                                        </span>
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
