import { cn } from '@/lib/utils';
import { Loader2, Minus, Plus, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Lo mínimo de una categoría para explicar cómo se juega (mismos nombres de campo que el formulario). */
export interface PreviewCategory {
    format: string;
    capacity?: number | '';
    group_size?: number | '';
    qualifiers_per_group?: number | '';
    has_consolation?: boolean;
    rounds?: number | '' | null;
    match_format?: Record<string, unknown>;
    tiebreakers?: string[] | null;
}

interface PreviewResult {
    summary: string;
    lines: string[];
    teams: number;
    unit: string;
}

const INDIVIDUAL = ['americano', 'mexicano'];

/**
 * «Vista previa en palabras»: el servidor explica cómo se jugará la categoría con N parejas usando las mismas
 * reglas del sorteo. Se actualiza al cambiar cualquier opción. La usan el asistente y el formulario de categoría.
 */
export function FormatPreview({ category, teams: initialTeams, className }: { category: PreviewCategory; teams?: number; className?: string }) {
    const individual = INDIVIDUAL.includes(category.format);
    const fallback = typeof category.capacity === 'number' && category.capacity > 0 ? category.capacity : individual ? 8 : 12;
    const [teams, setTeams] = useState<number>(initialTeams ?? fallback);
    const [touched, setTouched] = useState(false);
    const [result, setResult] = useState<PreviewResult | null>(null);
    const [loading, setLoading] = useState(false);
    const timer = useRef<number>(undefined);
    const seq = useRef(0);

    // Mientras no se toque el simulador, sigue al cupo de la categoría.
    useEffect(() => {
        if (!touched && initialTeams === undefined && typeof category.capacity === 'number' && category.capacity > 0) setTeams(category.capacity);
    }, [category.capacity, touched, initialTeams]);

    const key = JSON.stringify([category, teams]);
    useEffect(() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(async () => {
            const id = ++seq.current;
            setLoading(true);
            try {
                const params: Record<string, unknown> = {
                    format: category.format,
                    teams,
                    capacity: category.capacity || undefined,
                    group_size: category.group_size || undefined,
                    qualifiers_per_group: category.qualifiers_per_group || undefined,
                    has_consolation: category.has_consolation ? 1 : 0,
                    rounds: category.rounds || undefined,
                    match_format: Object.fromEntries(
                        Object.entries(category.match_format ?? {})
                            .filter(([, v]) => v !== '' && v !== null && v !== undefined && typeof v !== 'object')
                            .map(([k, v]) => [k, typeof v === 'boolean' ? (v ? 1 : 0) : v]),
                    ),
                    tiebreakers: category.tiebreakers ?? undefined,
                };
                const res = await fetch(route('admin.tournaments.preview', params as never), { headers: { Accept: 'application/json' } });
                if (res.ok && id === seq.current) setResult(await res.json());
            } catch {
                // Sin conexión: se mantiene la última vista previa.
            } finally {
                if (id === seq.current) setLoading(false);
            }
        }, 250);
        return () => window.clearTimeout(timer.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const unit = individual ? 'jugadores' : 'parejas';
    const change = (d: number) => {
        setTouched(true);
        setTeams((t) => Math.max(2, Math.min(128, t + d)));
    };

    return (
        <div className={cn('border-club/25 from-club/[0.06] rounded-2xl border bg-gradient-to-br to-transparent p-4', className)}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold">
                    <Sparkles className="text-club size-4" /> Así se jugaría
                    {loading && <Loader2 className="text-muted-foreground size-3.5 animate-spin" />}
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">Simular con</span>
                    <button
                        type="button"
                        onClick={() => change(-1)}
                        className="bg-background hover:bg-muted flex size-7 items-center justify-center rounded-full border"
                        aria-label="Menos"
                    >
                        <Minus className="size-3.5" />
                    </button>
                    <span className="tabular w-7 text-center text-sm font-bold">{teams}</span>
                    <button
                        type="button"
                        onClick={() => change(1)}
                        className="bg-background hover:bg-muted flex size-7 items-center justify-center rounded-full border"
                        aria-label="Más"
                    >
                        <Plus className="size-3.5" />
                    </button>
                    <span className="text-muted-foreground">{unit}</span>
                </div>
            </div>
            {result ? (
                <ul className="mt-3 space-y-1.5 text-sm leading-relaxed">
                    {result.lines.map((l, i) => (
                        <li key={i} className="flex gap-2">
                            <span className="bg-club mt-2 size-1.5 shrink-0 rounded-full" />
                            <span>{l}</span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-muted-foreground mt-3 text-sm">Calculando…</p>
            )}
        </div>
    );
}
