import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { UserBrief } from '@/types';
import { Loader2, Search, ShieldAlert, Star, UserPlus, UserRound, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type FoundPlayer = UserBrief & { sanctioned?: boolean; is_member?: boolean };

/**
 * Buscador de jugadores del club (nombre, teléfono, RUT o correo).
 * Consulta admin.members.search; `onCreate` permite alta rápida con el texto escrito.
 */
export function PlayerSearch({
    value,
    onChange,
    placeholder = 'Buscar jugador…',
    onCreate,
    className,
    exclude = [],
    createLabel = (text: string) => `Registrar «${text}» como jugador nuevo`,
    onGuest,
    guestLabel = (text: string) => `Anotar «${text}» como invitado`,
    guestHint = 'No se guarda en la lista de jugadores.',
}: {
    value: FoundPlayer | null;
    onChange: (p: FoundPlayer | null) => void;
    placeholder?: string;
    onCreate?: (text: string) => void;
    className?: string;
    exclude?: number[];
    createLabel?: (text: string) => string;
    /** Opción principal para anotar el nombre como invitado, sin guardarlo en la lista de jugadores. */
    onGuest?: (text: string) => void;
    guestLabel?: (text: string) => string;
    guestHint?: string;
}) {
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<FoundPlayer[]>([]);
    const timer = useRef<number>(undefined);

    useEffect(() => {
        if (!open) return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(async () => {
            setLoading(true);
            try {
                const res = await fetch(route('admin.members.search', { q }), { headers: { Accept: 'application/json' } });
                setResults(await res.json());
            } finally {
                setLoading(false);
            }
        }, 180);
        return () => window.clearTimeout(timer.current);
    }, [q, open]);

    if (value) {
        return (
            <div className={cn('bg-accent/40 flex h-10 items-center justify-between gap-2 rounded-md border px-3 text-sm', className)}>
                <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{value.name}</span>
                    {value.is_member && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />}
                    {value.sanctioned && <ShieldAlert className="text-destructive size-4 shrink-0" />}
                </span>
                <button type="button" onClick={() => onChange(null)} className="text-muted-foreground hover:text-foreground" aria-label="Quitar">
                    <X className="size-4" />
                </button>
            </div>
        );
    }

    const list = results.filter((r) => !exclude.includes(r.id));

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverAnchor asChild>
                <div className={cn('relative', className)}>
                    <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <input
                        value={q}
                        onChange={(e) => {
                            setQ(e.target.value);
                            setOpen(true);
                        }}
                        onFocus={() => setOpen(true)}
                        placeholder={placeholder}
                        className="border-input bg-background focus-visible:ring-ring flex h-10 w-full rounded-md border py-2 pr-3 pl-9 text-sm focus-visible:ring-2 focus-visible:outline-none"
                    />
                </div>
            </PopoverAnchor>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-72 p-1" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
                {loading && list.length === 0 && (
                    <div className="text-muted-foreground flex items-center gap-2 px-3 py-3 text-sm">
                        <Loader2 className="size-4 animate-spin" /> Buscando…
                    </div>
                )}
                {!loading && list.length === 0 && <div className="text-muted-foreground px-3 py-3 text-sm">Sin resultados.</div>}
                <div className="max-h-72 overflow-y-auto">
                    {list.map((p) => (
                        <button
                            type="button"
                            key={p.id}
                            disabled={p.sanctioned}
                            onClick={() => {
                                onChange(p);
                                setOpen(false);
                                setQ('');
                            }}
                            className="hover:bg-accent flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <span className="min-w-0">
                                <span className="flex items-center gap-1.5 font-medium">
                                    {p.name}
                                    {p.is_member && <Star className="size-3 fill-amber-400 text-amber-400" />}
                                </span>
                                <span className="text-muted-foreground block truncate text-xs">{[p.phone, p.email].filter(Boolean).join(' · ')}</span>
                            </span>
                            {p.sanctioned && <span className="text-destructive shrink-0 text-xs font-semibold">Sancionado</span>}
                        </button>
                    ))}
                </div>
                {onGuest && q.trim().length > 1 && (
                    <button
                        type="button"
                        onClick={() => {
                            onGuest(q.trim());
                            setOpen(false);
                        }}
                        className="hover:bg-accent mt-1 flex w-full items-start gap-2 rounded-lg border-t px-3 py-2 text-left text-sm font-medium"
                    >
                        <UserRound className="mt-0.5 size-4 shrink-0" />
                        <span>
                            {guestLabel(q.trim())}
                            <span className="text-muted-foreground block text-xs font-normal">{guestHint}</span>
                        </span>
                    </button>
                )}
                {onCreate && q.trim().length > 2 && (
                    <button
                        type="button"
                        onClick={() => {
                            onCreate(q.trim());
                            setOpen(false);
                        }}
                        className="text-primary hover:bg-accent mt-1 flex w-full items-center gap-2 rounded-lg border-t px-3 py-2 text-left text-sm font-medium"
                    >
                        <UserPlus className="size-4" /> {createLabel(q.trim())}
                    </button>
                )}
            </PopoverContent>
        </Popover>
    );
}
