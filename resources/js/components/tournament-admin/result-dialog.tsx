import { EnumBadge, LiveBadge } from '@/components/padel/enum-badge';
import { NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { router } from '@inertiajs/react';
import { AlertTriangle, CalendarClock, Check, Eraser, Loader2, Minus, Plus, Radio, Trophy } from 'lucide-react';
import { useState } from 'react';
import { type CategoryData, keep } from './types';

/** Diálogo de resultado de un partido: marcador final, marcador en vivo y horario. */
export function ResultDialog({
    match,
    category,
    courts,
    onClose,
}: {
    match: Match | null;
    category: CategoryData | null;
    courts: { id: number; name: string }[];
    onClose: () => void;
}) {
    return (
        <Dialog open={!!match} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[94vh] gap-0 overflow-y-auto p-0 sm:max-w-xl">
                {match && category && <ResultBody key={match.id} match={match} category={category} courts={courts} onClose={onClose} />}
            </DialogContent>
        </Dialog>
    );
}

type Status = 'finished' | 'retired' | 'walkover';
type Cell = number | '';

function ResultBody({
    match,
    category,
    courts,
    onClose,
}: {
    match: Match;
    category: CategoryData;
    courts: { id: number; name: string }[];
    onClose: () => void;
}) {
    const mf = category.match_format;
    const points = category.is_points;
    const maxSets = points ? 1 : mf.sets === 1 ? 1 : 3;
    const setLabel = (i: number) => (points ? 'Puntos' : maxSets === 3 && i === 2 && mf.super_tiebreak ? 'Súper TB' : `Set ${i + 1}`);

    const initialSets: Cell[][] = Array.from({ length: maxSets }, (_, i) => [match.score[i]?.[0] ?? '', match.score[i]?.[1] ?? '']);
    const [sets, setSets] = useState<Cell[][]>(initialSets);
    const [status, setStatus] = useState<Status>(['retired', 'walkover'].includes(match.status.value) ? (match.status.value as Status) : 'finished');
    const [winner, setWinner] = useState<1 | 2 | null>(match.winner);
    const [notes, setNotes] = useState(match.notes ?? '');
    const [mode, setMode] = useState<'result' | 'live'>(match.status.value === 'in_play' ? 'live' : 'result');
    const [busy, setBusy] = useState(false);
    const [confirmClear, setConfirmClear] = useState(false);

    const liveInit = match.score.length ? match.score.map((s) => [s[0] ?? 0, s[1] ?? 0]) : [[0, 0]];
    const [live, setLive] = useState<number[][]>(liveInit);

    const [courtId, setCourtId] = useState<string>(match.court_id ? String(match.court_id) : '');
    const [when, setWhen] = useState<string>(match.scheduled_at ? match.scheduled_at.slice(0, 16) : '');
    // «Lo acordé con la pareja»: programa aunque choque con una restricción horaria (queda en la auditoría).
    const [force, setForce] = useState(false);
    const restrictions = [match.team1, match.team2]
        .map((t) => category.registrations.find((r) => r.id === t.registration_id))
        .filter((r) => r?.unavailability_text)
        .map((r) => `${r!.name}: ${r!.unavailability_text!.replace(/^No puede: /, 'no puede ')}`);

    const teams = [match.team1, match.team2];
    const disabled = !match.ready;
    const hasResult = match.done || match.status.value === 'in_play' || match.score.length > 0;

    const setCell = (i: number, side: 0 | 1, v: string) => {
        const n = v.replace(/\D/g, '');
        setSets((prev) =>
            prev.map((s, k) => (k === i ? (side === 0 ? [n === '' ? '' : Math.min(99, +n), s[1]] : [s[0], n === '' ? '' : Math.min(99, +n)]) : s)),
        );
    };

    const filledSets = (list: Cell[][]) =>
        list.filter((s) => s[0] !== '' || s[1] !== '').map((s) => [s[0] === '' ? 0 : s[0], s[1] === '' ? 0 : s[1]]);

    const save = (payloadSets: (number | '')[][], st: Status = status) => {
        setBusy(true);
        router.post(
            route('admin.matches.result', { match: match.id }),
            { sets: filledSets(payloadSets), status: st, winner: st === 'finished' ? null : winner, notes: notes || null },
            { ...keep, onSuccess: (page) => !hasFlashError(page.props) && onClose(), onFinish: () => setBusy(false) },
        );
    };

    const pushLive = (next: number[][]) => {
        setLive(next);
        router.post(route('admin.matches.live', { match: match.id }), { sets: next }, { ...keep });
    };
    const bump = (i: number, side: 0 | 1, d: number) =>
        pushLive(live.map((s, k) => (k === i ? s.map((v, j) => (j === side ? Math.max(0, Math.min(99, v + d)) : v)) : s)));

    const clear = () => {
        setBusy(true);
        router.post(
            route('admin.matches.clear', { match: match.id }),
            {},
            { ...keep, onSuccess: (page) => !hasFlashError(page.props) && onClose(), onFinish: () => setBusy(false) },
        );
    };

    const schedule = (empty = false) => {
        router.post(
            route('admin.matches.assign', { match: match.id }),
            empty ? { court_id: null, scheduled_at: null } : { court_id: courtId ? Number(courtId) : null, scheduled_at: when || null, force },
            { ...keep, onSuccess: () => empty && (setCourtId(''), setWhen('')) },
        );
    };

    // Ganador provisorio según lo tipeado (sólo para resaltar).
    const typed = filledSets(sets) as number[][];
    const tally = typed.reduce((acc, [a, b]) => (points ? [acc[0] + a, acc[1] + b] : [acc[0] + (a > b ? 1 : 0), acc[1] + (b > a ? 1 : 0)]), [0, 0]);
    const leading = status === 'finished' ? (tally[0] > tally[1] ? 1 : tally[1] > tally[0] ? 2 : null) : winner;

    return (
        <>
            <div className="bg-court-pattern px-6 pt-6 pb-5 text-white">
                <DialogHeader className="text-left">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-widest text-white/70 uppercase">
                        <span>{category.full_name}</span>
                        <span>·</span>
                        <span>{match.round_label ?? (match.group ? `Grupo ${match.group}` : `Ronda ${match.round}`)}</span>
                        <span className="ml-auto">
                            {match.status.value === 'in_play' ? (
                                <LiveBadge />
                            ) : (
                                <EnumBadge value={match.status} className="bg-white/15 text-white ring-white/20" />
                            )}
                        </span>
                    </div>
                    <DialogTitle className="sr-only">Resultado del partido</DialogTitle>
                    <DialogDescription className="sr-only">
                        {match.team1.full} contra {match.team2.full}
                    </DialogDescription>
                </DialogHeader>
                <div className="mt-3 grid gap-1.5">
                    {teams.map((t, i) => (
                        <div
                            key={i}
                            className={cn(
                                'flex items-center gap-2 rounded-xl px-3 py-2 transition',
                                leading === i + 1 ? 'bg-ball text-ball-foreground' : 'bg-white/5',
                            )}
                        >
                            <span className="min-w-0 flex-1">
                                <span className="font-display block truncate font-bold">{t.players.length ? t.name : 'Por definir'}</span>
                                {t.full && t.full !== t.name && (
                                    <span className={cn('block truncate text-xs', leading === i + 1 ? 'text-ball-foreground/70' : 'text-white/60')}>
                                        {t.full}
                                    </span>
                                )}
                            </span>
                            {leading === i + 1 && <Trophy className="size-4 shrink-0" />}
                        </div>
                    ))}
                </div>
            </div>

            <div className="grid gap-5 p-6">
                {disabled ? (
                    <div className="flex gap-3 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                        <AlertTriangle className="size-5 shrink-0" />
                        <span>
                            Todavía faltan equipos en este partido. Podrás cargar el resultado cuando se definan los cruces; mientras, puedes
                            programar su horario.
                        </span>
                    </div>
                ) : (
                    <>
                        {/* Un partido terminado se corrige con el resultado final: el marcador en vivo lo reabriría. */}
                        {!match.done && (
                            <div className="bg-muted grid grid-cols-2 gap-1 rounded-xl p-1">
                                {(
                                    [
                                        ['result', 'Resultado final', Check],
                                        ['live', 'Marcador en vivo', Radio],
                                    ] as const
                                ).map(([k, l, Icon]) => (
                                    <button
                                        key={k}
                                        type="button"
                                        onClick={() => setMode(k)}
                                        className={cn(
                                            'flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition',
                                            mode === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <Icon className={cn('size-4', k === 'live' && mode === k && 'text-rose-500')} />
                                        {l}
                                    </button>
                                ))}
                            </div>
                        )}

                        {mode === 'result' || match.done ? (
                            <>
                                <div className="grid grid-cols-3 gap-1 rounded-xl border p-1">
                                    {(
                                        [
                                            ['finished', 'Terminado'],
                                            ['retired', 'Retiro'],
                                            ['walkover', 'W.O.'],
                                        ] as const
                                    ).map(([k, l]) => (
                                        <button
                                            key={k}
                                            type="button"
                                            onClick={() => setStatus(k)}
                                            className={cn(
                                                'rounded-lg py-1.5 text-sm font-medium transition',
                                                status === k ? 'bg-court dark:bg-primary text-white' : 'text-muted-foreground hover:bg-muted',
                                            )}
                                        >
                                            {l}
                                        </button>
                                    ))}
                                </div>

                                {status !== 'walkover' && (
                                    <div className="overflow-x-auto">
                                        <table className="w-full">
                                            <thead>
                                                <tr className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
                                                    <th className="pb-2 text-left">Pareja</th>
                                                    {sets.map((_, i) => (
                                                        <th key={i} className="w-16 pb-2 text-center">
                                                            {setLabel(i)}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {teams.map((t, side) => (
                                                    <tr key={side}>
                                                        <td className="max-w-0 truncate py-1 pr-2 text-sm font-semibold">{t.name}</td>
                                                        {sets.map((s, i) => (
                                                            <td key={i} className="px-1 py-1">
                                                                <input
                                                                    inputMode="numeric"
                                                                    value={s[side]}
                                                                    onChange={(e) => setCell(i, side as 0 | 1, e.target.value)}
                                                                    onFocus={(e) => e.target.select()}
                                                                    placeholder="–"
                                                                    aria-label={`${setLabel(i)} ${t.name}`}
                                                                    className="tabular border-input bg-background font-display focus-visible:border-primary focus-visible:ring-primary/30 h-12 w-full rounded-lg border text-center text-xl font-bold focus-visible:ring-2 focus-visible:outline-none"
                                                                />
                                                            </td>
                                                        ))}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        <p className="text-muted-foreground mt-2 text-xs">
                                            {points
                                                ? mf.mode === 'time'
                                                    ? `Ronda de ${mf.minutes ?? 20} minutos: anota los puntos de cada lado; si quedan iguales es empate.`
                                                    : `Partido a ${mf.americano_points ?? 24} puntos.`
                                                : `${mf.sets === 1 ? 'Un set' : 'Al mejor de 3'} a ${mf.games_per_set} games${mf.golden_point ? ', punto de oro' : ''}${mf.sets === 3 && mf.super_tiebreak ? `; tercer set súper tie-break a ${mf.tiebreak_points ?? 11}` : ''}.`}
                                            {status === 'retired' && ' En retiro, anota el marcador hasta el abandono.'}
                                        </p>
                                    </div>
                                )}

                                {status !== 'finished' && (
                                    <div>
                                        <div className="mb-2 text-[13px] font-medium">
                                            ¿Quién gana {status === 'walkover' ? 'por W.O.' : 'por retiro'}?
                                        </div>
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            {teams.map((t, i) => (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    onClick={() => setWinner((i + 1) as 1 | 2)}
                                                    className={cn(
                                                        'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition',
                                                        winner === i + 1 ? 'bg-ball/20 ring-ball border-lime-500 ring-2' : 'hover:border-primary/40',
                                                    )}
                                                >
                                                    <Trophy
                                                        className={cn(
                                                            'size-4 shrink-0',
                                                            winner === i + 1 ? 'dark:text-ball text-lime-700' : 'text-muted-foreground',
                                                        )}
                                                    />
                                                    <span className="truncate">{t.name}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <Textarea
                                    rows={2}
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="Notas (opcional): lesión, atraso, observaciones del juez…"
                                />

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <ClearButton show={hasResult} confirm={confirmClear} setConfirm={setConfirmClear} onClear={clear} busy={busy} />
                                    <Button
                                        size="lg"
                                        onClick={() => save(sets)}
                                        disabled={busy || (status !== 'finished' && !winner)}
                                        className="ml-auto px-6"
                                    >
                                        {busy ? <Loader2 className="animate-spin" /> : <Check />} Guardar resultado
                                    </Button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="grid gap-3">
                                    {live.map((s, i) => (
                                        <div key={i} className="rounded-2xl border p-3">
                                            <div className="text-muted-foreground mb-2 flex items-center justify-between text-[11px] font-bold tracking-wider uppercase">
                                                <span>{setLabel(i)}</span>
                                                {i === live.length - 1 && (
                                                    <span className="flex items-center gap-1 text-rose-500">
                                                        <span className="live-dot relative inline-block size-1.5 rounded-full bg-rose-500" /> En juego
                                                    </span>
                                                )}
                                            </div>
                                            <div className="grid gap-2">
                                                {teams.map((t, side) => (
                                                    <div key={side} className="flex items-center gap-3">
                                                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.name}</span>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="outline"
                                                            className="size-10 rounded-full"
                                                            onClick={() => bump(i, side as 0 | 1, -1)}
                                                            aria-label="Restar"
                                                        >
                                                            <Minus />
                                                        </Button>
                                                        <span className="tabular font-display w-12 text-center text-3xl font-extrabold">
                                                            {s[side]}
                                                        </span>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            className="bg-ball text-ball-foreground hover:bg-ball/85 size-10 rounded-full"
                                                            onClick={() => bump(i, side as 0 | 1, 1)}
                                                            aria-label="Sumar"
                                                        >
                                                            <Plus />
                                                        </Button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {live.length < maxSets && (
                                        <Button type="button" variant="outline" onClick={() => pushLive([...live, [0, 0]])}>
                                            <Plus /> {setLabel(live.length)}
                                        </Button>
                                    )}
                                    <ClearButton show={hasResult} confirm={confirmClear} setConfirm={setConfirmClear} onClear={clear} busy={busy} />
                                    <Button className="ml-auto" disabled={busy} onClick={() => save(live, 'finished')}>
                                        {busy ? <Loader2 className="animate-spin" /> : <Check />} Terminar partido
                                    </Button>
                                </div>
                                <p className="text-muted-foreground -mt-2 text-xs">
                                    Cada toque se publica al instante en la página del torneo y en la pantalla TV.
                                </p>
                            </>
                        )}
                    </>
                )}

                <div className="bg-muted/30 rounded-2xl border p-4">
                    <div className="mb-3 flex items-center gap-2 text-sm font-bold">
                        <CalendarClock className="text-primary size-4" /> Horario y cancha
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_1.3fr]">
                        <NativeSelect value={courtId} onChange={(e) => setCourtId(e.target.value)} aria-label="Cancha">
                            <option value="">Sin cancha</option>
                            {courts.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </NativeSelect>
                        <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Fecha y hora" />
                    </div>
                    {restrictions.length > 0 && (
                        <ul className="mt-2 grid gap-0.5 text-xs text-amber-700 dark:text-amber-400">
                            {restrictions.map((t) => (
                                <li key={t}>{t}</li>
                            ))}
                        </ul>
                    )}
                    <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm">
                        <Checkbox checked={force} onCheckedChange={(v) => setForce(v === true)} className="mt-0.5" />
                        <span>
                            Lo acordé con la pareja
                            <span className="text-muted-foreground block text-xs">
                                Permite un horario que choca con su restricción horaria. Queda registrado en la auditoría.
                            </span>
                        </span>
                    </label>
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                        {match.scheduled_at && (
                            <Button type="button" variant="ghost" size="sm" onClick={() => schedule(true)}>
                                Quitar horario
                            </Button>
                        )}
                        <Button type="button" variant="secondary" size="sm" onClick={() => schedule()} disabled={!courtId || !when}>
                            Guardar horario
                        </Button>
                    </div>
                </div>
            </div>
        </>
    );
}

function ClearButton({
    show,
    confirm,
    setConfirm,
    onClear,
    busy,
}: {
    show: boolean;
    confirm: boolean;
    setConfirm: (v: boolean) => void;
    onClear: () => void;
    busy: boolean;
}) {
    if (!show) return null;
    if (!confirm)
        return (
            <Button type="button" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirm(true)}>
                <Eraser /> Borrar resultado
            </Button>
        );
    return (
        <span className="bg-destructive/10 text-destructive flex items-center gap-2 rounded-lg px-2 py-1 text-sm">
            ¿Borrar el marcador?
            <Button type="button" size="sm" variant="destructive" onClick={onClear} disabled={busy}>
                Sí, borrar
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                No
            </Button>
        </span>
    );
}

function hasFlashError(props: Record<string, unknown>): boolean {
    const flash = props.flash as { error?: string | null } | undefined;
    return !!flash?.error;
}
