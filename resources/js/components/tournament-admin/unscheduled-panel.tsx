import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { router } from '@inertiajs/react';
import { ArrowLeftRight, CalendarX2, ChevronDown, Clock, Lightbulb, Loader2, MessageCircle, Pencil } from 'lucide-react';
import { useState } from 'react';
import { type CategoryData, keep } from './types';

export interface Suggestion {
    type: 'ask' | 'swap' | 'outside';
    text: string;
    apply: Record<string, string | number | boolean>;
}

export interface UnplacedReport {
    match_id: number;
    label: string;
    suggestions: Suggestion[] | null;
}

const ICONS = { ask: MessageCircle, swap: ArrowLeftRight, outside: Clock };

/** Partidos sin horario (tras programar), con sugerencias para ubicarlos y botón «Aplicar». */
export function UnscheduledPanel({
    categories,
    report,
    onMatch,
}: {
    categories: CategoryData[];
    report: UnplacedReport[] | null;
    onMatch: (m: Match) => void;
}) {
    const [open, setOpen] = useState(true);
    // Sólo categorías que ya se empezaron a programar (o que salieron en el último informe): un americano que se
    // juega por rondas con cronómetro, sin horario por partido, no debe aparecer como pendiente.
    const reported = new Set((report ?? []).map((r) => r.match_id));
    const inPlay = categories.filter((c) => c.matches.some((m) => m.scheduled_at || reported.has(m.id)));
    const all = inPlay.flatMap((c) => c.matches.map((m) => ({ m, c })));
    const pending = all.filter(({ m }) => !m.done && !m.scheduled_at && !['bye', 'in_play'].includes(m.status.value));
    const someScheduled = all.some(({ m }) => m.scheduled_at);
    // Antes de la primera programación todos están sin horario: no hace falta el panel.
    if (!pending.length || (!someScheduled && !report?.length)) return null;
    const preload = new Map((report ?? []).map((r) => [r.match_id, r.suggestions]));

    return (
        <div className="mt-4 rounded-3xl border border-amber-300/60 bg-amber-50/60 p-4 sm:p-5 dark:bg-amber-500/5">
            <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
                <CalendarX2 className="size-5 text-amber-600" />
                <span className="font-display text-lg font-bold">Partidos sin horario</span>
                <span className="tabular rounded-full bg-amber-500 px-2 text-xs font-bold text-white">{pending.length}</span>
                <ChevronDown className={cn('text-muted-foreground ml-auto size-5 transition', open && 'rotate-180')} />
            </button>
            {open && (
                <>
                    <p className="text-muted-foreground mt-1 text-sm">
                        No cupieron en las jornadas elegidas. Revisa las sugerencias, asígnalos a mano o amplía las jornadas y vuelve a programar.
                    </p>
                    <ul className="mt-3 grid gap-2">
                        {pending.slice(0, 40).map(({ m, c }) => (
                            <UnscheduledRow
                                key={`${m.id}-${preload.has(m.id) ? 'r' : 'n'}`}
                                match={m}
                                category={c}
                                preloaded={preload.get(m.id) ?? null}
                                onMatch={onMatch}
                            />
                        ))}
                    </ul>
                    {pending.length > 40 && <p className="text-muted-foreground mt-2 text-xs">Y {pending.length - 40} más.</p>}
                </>
            )}
        </div>
    );
}

function UnscheduledRow({
    match: m,
    category,
    preloaded,
    onMatch,
}: {
    match: Match;
    category: CategoryData;
    preloaded: Suggestion[] | null;
    onMatch: (m: Match) => void;
}) {
    const [list, setList] = useState<Suggestion[] | null>(preloaded);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [applying, setApplying] = useState<number | null>(null);

    const load = async () => {
        setLoading(true);
        setMessage(null);
        try {
            const res = await fetch(route('admin.matches.suggestions', { match: m.id }), { headers: { Accept: 'application/json' } });
            const json = await res.json();
            if (!res.ok) setMessage(json.message ?? 'No se pudieron calcular las sugerencias.');
            else {
                setList(json.suggestions ?? []);
                if (json.message) setMessage(json.message);
            }
        } catch {
            setMessage('No se pudieron calcular las sugerencias.');
        } finally {
            setLoading(false);
        }
    };

    const apply = (k: number, s: Suggestion) => {
        setApplying(k);
        router.post(route('admin.matches.suggestion', { match: m.id }), s.apply, { ...keep, onFinish: () => setApplying(null) });
    };

    return (
        <li className="bg-card rounded-2xl border p-3">
            <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                    <div className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
                        {category.name} · {m.round_label ?? `Ronda ${m.round}`}
                    </div>
                    <div className="truncate text-sm font-semibold">
                        {m.team1.name} <span className="text-muted-foreground font-normal">vs</span> {m.team2.name}
                    </div>
                </div>
                {list === null && (
                    <Button size="sm" variant="outline" onClick={load} disabled={loading}>
                        {loading ? <Loader2 className="animate-spin" /> : <Lightbulb />} Sugerencias
                    </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => onMatch(m)}>
                    <Pencil /> Asignar a mano
                </Button>
            </div>
            {message && <p className="text-muted-foreground mt-2 text-xs">{message}</p>}
            {list !== null && (
                <ul className="mt-2 grid gap-1.5">
                    {list.length === 0 && (
                        <li className="text-muted-foreground text-xs">
                            No encontramos turnos que sirvan. Agrega canchas o jornadas, o asígnalo a mano.
                        </li>
                    )}
                    {list.map((s, k) => {
                        const Icon = ICONS[s.type];
                        return (
                            <li key={k} className="bg-muted/40 flex items-start gap-2 rounded-xl px-3 py-2 text-sm">
                                <Icon className="text-primary mt-0.5 size-4 shrink-0" />
                                <span className="flex-1">{s.text}</span>
                                <Button size="sm" className="h-7 shrink-0" onClick={() => apply(k, s)} disabled={applying !== null}>
                                    {applying === k && <Loader2 className="animate-spin" />} Aplicar
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </li>
    );
}
