import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { Field, NativeSelect } from '@/components/padel/field';
import {
    computeStandings,
    InterclubMatchRow,
    InterclubStandings,
    type InterclubMatch,
    type InterclubPair,
    type InterclubTeam,
} from '@/components/padel/interclub';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { router, useForm } from '@inertiajs/react';
import { Check, ClipboardPaste, Loader2, Pencil, Plus, Shield, Swords, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { type CategoryData } from './types';

/** Equipos (clubes) del interclub: el del club viene solo; se agregan los demás. */
export function InterclubTeams({ tournament, teams }: { tournament: Tournament; teams: InterclubTeam[] }) {
    const [importing, setImporting] = useState(false);
    const [name, setName] = useState('');
    const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const add = (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        router.post(
            route('admin.interclub.teams.store', { tournament: tournament.slug }),
            { name },
            { preserveScroll: true, preserveState: true, onSuccess: () => setName(''), onFinish: () => setBusy(false) },
        );
    };
    const save = () => {
        if (!editing) return;
        router.put(
            route('admin.interclub.teams.update', { team: editing.id }),
            { name: editing.name },
            { preserveScroll: true, preserveState: true, onSuccess: () => setEditing(null) },
        );
    };

    return (
        <div className="bg-card mt-6 rounded-2xl border p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                    <Shield className="size-4" /> Equipos ({teams.length})
                </div>
                <Button size="sm" onClick={() => setImporting(true)} disabled={teams.length < 2}>
                    <ClipboardPaste /> Pegar fixture
                </Button>
            </div>
            {importing && <ImportDialog tournament={tournament} teams={teams} onClose={() => setImporting(false)} />}
            <p className="text-muted-foreground mt-0.5 text-sm">
                Los clubes que juegan este interclub. Pueden ser dos o más (por ejemplo, cuatro equipos).
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                {teams.map((t) =>
                    editing?.id === t.id ? (
                        <span key={t.id} className="flex items-center gap-1">
                            <Input
                                value={editing.name}
                                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                                className="h-8 w-44"
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        save();
                                    }
                                }}
                            />
                            <Button size="icon" variant="ghost" className="size-8" onClick={save} aria-label="Guardar nombre">
                                <Check />
                            </Button>
                            <Button size="icon" variant="ghost" className="size-8" onClick={() => setEditing(null)} aria-label="Cancelar">
                                <X />
                            </Button>
                        </span>
                    ) : (
                        <span
                            key={t.id}
                            className={cn(
                                'flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-sm font-semibold',
                                t.is_own && 'border-primary bg-primary/10',
                            )}
                        >
                            {t.name}
                            <button
                                type="button"
                                onClick={() => setEditing({ id: t.id, name: t.name })}
                                className="text-muted-foreground hover:text-foreground rounded-full p-1"
                                aria-label={`Renombrar ${t.name}`}
                            >
                                <Pencil className="size-3.5" />
                            </button>
                            {!t.is_own && (
                                <ConfirmAction
                                    size="icon"
                                    variant="ghost"
                                    className="text-muted-foreground hover:text-destructive size-6 rounded-full"
                                    method="delete"
                                    title={`¿Quitar a «${t.name}»?`}
                                    description="Sólo se puede quitar un equipo sin partidos."
                                    href={route('admin.interclub.teams.destroy', { team: t.id })}
                                    destructive
                                    confirmLabel="Quitar"
                                    aria-label={`Quitar ${t.name}`}
                                >
                                    <X className="size-3.5" />
                                </ConfirmAction>
                            )}
                        </span>
                    ),
                )}
                <form onSubmit={add} className="flex items-center gap-1">
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Pádel del Sol" className="h-8 w-44" />
                    <Button type="submit" size="sm" variant="outline" disabled={busy || !name.trim()}>
                        <Plus /> Agregar equipo
                    </Button>
                </form>
            </div>
        </div>
    );
}

/** Partidos del interclub de una categoría, cargados a mano, con su tabla. */
export function InterclubPanel({
    tournament,
    category,
    matches,
    teams,
    pairs,
}: {
    tournament: Tournament;
    category: CategoryData;
    matches: InterclubMatch[];
    teams: InterclubTeam[];
    pairs: InterclubPair[];
}) {
    const perPair = tournament.matches_per_pair ?? 2;
    const [editing, setEditing] = useState<InterclubMatch | 'new' | null>(null);
    const [scoring, setScoring] = useState<InterclubMatch | null>(null);
    const mine = matches.filter((m) => m.category_id === category.id);

    return (
        <div className="grid gap-4">
            {mine.length > 0 && <InterclubStandings standings={computeStandings(teams, mine)} title={category.name} what="la categoría" />}

            <PairsBoard tournament={tournament} category={category} teams={teams} pairs={pairs} perPair={perPair} />

            <div className="flex items-center justify-between gap-2">
                <p className="text-muted-foreground text-sm">
                    Cada pareja juega {perPair} {perPair === 1 ? 'partido' : 'partidos'}. Los cruces se asignan a mano: «Pareja 1 de un equipo contra
                    Pareja 5 de otro».
                </p>
                <Button onClick={() => setEditing('new')} className="shrink-0" disabled={teams.length < 2}>
                    <Plus /> Agregar partido
                </Button>
            </div>
            {teams.length < 2 && <p className="text-sm text-amber-700">Primero agrega los otros equipos en «Equipos», arriba.</p>}

            {mine.length === 0 ? (
                <EmptyState
                    icon={Swords}
                    title="Sin partidos en esta categoría"
                    description="Agrega los partidos (o llaves) de esta categoría; después anotas los resultados y la tabla se actualiza sola."
                />
            ) : (
                <div className="bg-card rounded-2xl border px-4">
                    {mine.map((m) => (
                        <InterclubMatchRow key={m.id} m={m} teams={teams}>
                            <Button size="sm" variant={m.winner ? 'outline' : 'default'} onClick={() => setScoring(m)}>
                                {m.winner ? 'Cambiar resultado' : 'Resultado'}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditing(m)} aria-label="Editar partido">
                                <Pencil />
                            </Button>
                            <ConfirmAction
                                size="sm"
                                variant="ghost"
                                className="text-muted-foreground hover:text-destructive"
                                method="delete"
                                title="¿Eliminar este partido?"
                                description={`${m.pair1} vs ${m.pair2}. Si tenía resultado, deja de contar en la tabla.`}
                                href={route('admin.interclub.matches.destroy', { match: m.id })}
                                destructive
                                confirmLabel="Eliminar"
                                aria-label="Eliminar partido"
                            >
                                <Trash2 />
                            </ConfirmAction>
                        </InterclubMatchRow>
                    ))}
                </div>
            )}

            {editing && (
                <MatchDialog
                    key={editing === 'new' ? 'new' : editing.id}
                    tournament={tournament}
                    category={category}
                    teams={teams}
                    icPairs={pairs}
                    perPair={perPair}
                    match={editing === 'new' ? null : editing}
                    next={mine.length + 1}
                    onClose={() => setEditing(null)}
                />
            )}
            {scoring && <ResultDialog key={scoring.id} match={scoring} teams={teams} onClose={() => setScoring(null)} />}
        </div>
    );
}

function MatchDialog({
    tournament,
    category,
    teams,
    icPairs,
    perPair,
    match,
    next,
    onClose,
}: {
    tournament: Tournament;
    category: CategoryData;
    teams: InterclubTeam[];
    icPairs: InterclubPair[];
    perPair: number;
    match: InterclubMatch | null;
    next: number;
    onClose: () => void;
}) {
    const own = teams.find((t) => t.is_own);
    const form = useForm({
        category_id: category.id as number,
        label: match?.label ?? `Partido ${next}`,
        team1_id: (match?.team1_id ?? own?.id ?? '') as number | '',
        team2_id: (match?.team2_id ?? teams.find((t) => !t.is_own)?.id ?? '') as number | '',
        pair1_id: (match?.pair1_id ?? '') as number | '',
        pair2_id: (match?.pair2_id ?? '') as number | '',
        team1_names: match?.team1_names ?? '',
        team2_names: match?.team2_names ?? '',
        scheduled_at: match?.scheduled_at ?? `${tournament.starts_on}T`,
        court: match?.court ?? '',
    });
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            pair1_id: d.pair1_id || null,
            pair2_id: d.pair2_id || null,
            scheduled_at: d.scheduled_at && d.scheduled_at.length >= 16 ? d.scheduled_at : null,
        }));
        const opts = { preserveScroll: true, preserveState: true, onSuccess: onClose };
        if (match) form.put(route('admin.interclub.matches.update', { match: match.id }), opts);
        else form.post(route('admin.interclub.matches.store', { tournament: tournament.slug }), opts);
    };

    const side = (n: 1 | 2) => {
        const teamKey = n === 1 ? 'team1_id' : 'team2_id';
        const pairKey = n === 1 ? 'pair1_id' : 'pair2_id';
        const namesKey = n === 1 ? 'team1_names' : 'team2_names';
        const options = icPairs.filter((p) => p.team_id === form.data[teamKey] && p.category_id === category.id);
        return (
            <div className="grid gap-2 rounded-xl border p-3">
                <Field label={n === 1 ? 'Equipo' : 'Contra el equipo'} error={form.errors[teamKey]}>
                    <NativeSelect
                        value={form.data[teamKey]}
                        onChange={(e) => form.setData((d) => ({ ...d, [teamKey]: e.target.value ? Number(e.target.value) : '', [pairKey]: '' }))}
                    >
                        <option value="">Elige…</option>
                        {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
                {form.data[teamKey] !== '' &&
                    (options.length > 0 ? (
                        <Field label="Pareja" error={form.errors[pairKey]}>
                            <NativeSelect
                                value={form.data[pairKey]}
                                onChange={(e) => form.setData(pairKey, e.target.value ? Number(e.target.value) : '')}
                            >
                                <option value="">Elige la pareja…</option>
                                {options.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.label} ({p.matches}/{perPair} partidos)
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                    ) : (
                        <>
                            <p className="text-xs text-amber-700">Este equipo no tiene parejas en esta categoría: agrégalas en «Parejas».</p>
                            <Input
                                value={form.data[namesKey]}
                                onChange={(e) => form.setData(namesKey, e.target.value)}
                                placeholder="O escribe los nombres (ej.: Pérez / Soto)"
                            />
                        </>
                    ))}
            </div>
        );
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>{match ? 'Editar partido' : 'Agregar partido'}</DialogTitle>
                        <DialogDescription>{category.full_name}</DialogDescription>
                    </DialogHeader>
                    <Field label="Nombre del partido" hint="Ej.: Partido 1, Llave A, Semifinal, Final." error={form.errors.label}>
                        <Input value={form.data.label} onChange={(e) => form.setData('label', e.target.value)} />
                    </Field>
                    {side(1)}
                    {side(2)}
                    <div className="grid grid-cols-[1fr_8rem] gap-3">
                        <Field label="Día y hora" hint="Opcional." error={form.errors.scheduled_at}>
                            <Input
                                type="datetime-local"
                                value={form.data.scheduled_at}
                                onChange={(e) => form.setData('scheduled_at', e.target.value)}
                            />
                        </Field>
                        <Field label="Cancha" error={form.errors.court}>
                            <Input value={form.data.court} onChange={(e) => form.setData('court', e.target.value)} placeholder="Ej.: 3" />
                        </Field>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.team1_id || !form.data.team2_id}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {match ? 'Guardar' : 'Agregar'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function ResultDialog({ match, teams, onClose }: { match: InterclubMatch; teams: InterclubTeam[]; onClose: () => void }) {
    const form = useForm({ score: match.score ?? '', winner: match.winner as 1 | 2 | null });
    const name = (id: number) => teams.find((t) => t.id === id)?.name ?? '';
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(route('admin.interclub.matches.result', { match: match.id }), { preserveScroll: true, preserveState: true, onSuccess: onClose });
    };
    // Ganador sugerido por los sets (primero los games del equipo de la izquierda).
    const sets = [...form.data.score.matchAll(/(\d{1,2})\s*[-–/]\s*(\d{1,2})/g)];
    const one = sets.filter((s) => Number(s[1]) > Number(s[2])).length;
    const two = sets.filter((s) => Number(s[2]) > Number(s[1])).length;
    const winner = form.data.winner ?? (sets.length && one !== two ? (one > two ? 1 : 2) : null);

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Resultado</DialogTitle>
                        <DialogDescription>
                            {match.pair1} ({name(match.team1_id)}) vs {match.pair2} ({name(match.team2_id)})
                        </DialogDescription>
                    </DialogHeader>
                    <Field
                        label={`Sets (primero los games de ${name(match.team1_id)})`}
                        hint="Ej.: 6-3 4-6 10-8. Puedes dejarlo vacío y marcar sólo quién ganó."
                        error={form.errors.score}
                    >
                        <Input
                            value={form.data.score}
                            onChange={(e) => form.setData((d) => ({ ...d, score: e.target.value, winner: null }))}
                            placeholder="6-3 6-4"
                            autoFocus
                        />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                        {([1, 2] as const).map((w) => (
                            <button
                                key={w}
                                type="button"
                                onClick={() => form.setData('winner', w)}
                                className={cn(
                                    'rounded-xl border px-3 py-2.5 text-sm font-semibold transition',
                                    winner === w
                                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                                        : 'hover:bg-accent',
                                )}
                            >
                                Gana {name(w === 1 ? match.team1_id : match.team2_id)}
                            </button>
                        ))}
                    </div>
                    <DialogFooter className="gap-2">
                        {match.winner && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="text-muted-foreground mr-auto"
                                onClick={() => {
                                    form.transform(() => ({ score: null, winner: null }));
                                    form.post(route('admin.interclub.matches.result', { match: match.id }), {
                                        preserveScroll: true,
                                        preserveState: true,
                                        onSuccess: onClose,
                                    });
                                }}
                            >
                                Borrar resultado
                            </Button>
                        )}
                        <Button type="button" variant="outline" onClick={onClose}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || (!winner && !form.data.score.trim())}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Guardar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Parejas numeradas de cada equipo en la categoría, con cuántos partidos tiene asignados cada una. */
function PairsBoard({
    tournament,
    category,
    teams,
    pairs,
    perPair,
}: {
    tournament: Tournament;
    category: CategoryData;
    teams: InterclubTeam[];
    pairs: InterclubPair[];
    perPair: number;
}) {
    const [count, setCount] = useState<Record<number, number>>({});
    // Inscripciones de la nómina sin pareja con partidos: para vincular las parejas cargadas con nombres (p. ej. desde el fixture).
    const linkedRegs = new Set(pairs.filter((p) => p.from_roster && p.matches > 0).map((p) => p.registration_id));
    const unlinked = category.registrations.filter((r) => ['pending', 'confirmed'].includes(r.status.value) && !linkedRegs.has(r.id));
    const [editing, setEditing] = useState<{ id: number; names: string } | null>(null);
    const add = (team: InterclubTeam) =>
        router.post(
            route('admin.interclub.pairs.store', { tournament: tournament.slug }),
            { category_id: category.id, team_id: team.id, count: count[team.id] ?? 1 },
            { preserveScroll: true, preserveState: true },
        );
    const save = () =>
        editing &&
        router.put(
            route('admin.interclub.pairs.update', { pair: editing.id }),
            { names: editing.names },
            { preserveScroll: true, preserveState: true, onSuccess: () => setEditing(null) },
        );

    return (
        <div className="bg-card rounded-2xl border p-4">
            <div className="font-bold">Parejas</div>
            <p className="text-muted-foreground mb-3 text-sm">
                Las de {teams.find((t) => t.is_own)?.name ?? 'tu club'} salen de la nómina. A los otros equipos agrégales sus parejas (los nombres son
                opcionales).
            </p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {teams.map((team) => {
                    const list = pairs.filter((p) => p.team_id === team.id && p.category_id === category.id);
                    return (
                        <div key={team.id} className={cn('rounded-xl border p-3', team.is_own && 'border-primary/40 bg-primary/5')}>
                            <div className="mb-2 text-sm font-bold">{team.name}</div>
                            {list.length === 0 && (
                                <p className="text-muted-foreground text-xs">
                                    {team.is_own ? 'Inscribe parejas en «Nómina».' : 'Sin parejas todavía.'}
                                </p>
                            )}
                            <ul className="grid gap-1">
                                {list.map((p) => (
                                    <li key={p.id} className="flex items-center gap-1.5 text-sm">
                                        <span className="bg-muted tabular flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                                            {p.number}
                                        </span>
                                        {editing?.id === p.id ? (
                                            <Input
                                                value={editing.names}
                                                onChange={(e) => setEditing({ ...editing, names: e.target.value })}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        save();
                                                    }
                                                    if (e.key === 'Escape') setEditing(null);
                                                }}
                                                onBlur={save}
                                                className="h-7"
                                                placeholder="Nombres (opcional)"
                                                autoFocus
                                            />
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={p.from_roster}
                                                onClick={() => setEditing({ id: p.id, names: p.names ?? '' })}
                                                className="min-w-0 flex-1 truncate text-left enabled:hover:underline"
                                                title={p.from_roster ? undefined : 'Escribir nombres'}
                                            >
                                                {p.names ?? <span className="text-muted-foreground italic">sin nombres</span>}
                                                {!p.from_roster && <Pencil className="text-muted-foreground ml-1 inline size-3" />}
                                            </button>
                                        )}
                                        <span
                                            className={cn(
                                                'tabular shrink-0 text-xs',
                                                p.matches >= perPair ? 'font-semibold text-emerald-600' : 'text-muted-foreground',
                                            )}
                                            title="Partidos asignados"
                                        >
                                            {p.matches}/{perPair}
                                        </span>
                                        {team.is_own && !p.from_roster && unlinked.length > 0 && (
                                            <select
                                                value=""
                                                onChange={(e) =>
                                                    e.target.value &&
                                                    router.post(
                                                        route('admin.interclub.pairs.link', { pair: p.id }),
                                                        { registration_id: Number(e.target.value) },
                                                        { preserveScroll: true, preserveState: true },
                                                    )
                                                }
                                                className="bg-background h-6 max-w-24 shrink-0 rounded border text-[11px]"
                                                aria-label={`Vincular pareja ${p.number} con la nómina`}
                                                title="Vincular con la nómina"
                                            >
                                                <option value="">Vincular…</option>
                                                {unlinked.map((r) => (
                                                    <option key={r.id} value={r.id}>
                                                        {r.name}
                                                    </option>
                                                ))}
                                            </select>
                                        )}
                                        {!p.from_roster && p.matches === 0 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    router.delete(route('admin.interclub.pairs.destroy', { pair: p.id }), {
                                                        preserveScroll: true,
                                                        preserveState: true,
                                                    })
                                                }
                                                className="text-muted-foreground hover:text-destructive shrink-0"
                                                aria-label={`Quitar pareja ${p.number}`}
                                            >
                                                <X className="size-3.5" />
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            {!team.is_own && (
                                <div className="mt-2 flex items-center gap-1">
                                    <Input
                                        type="number"
                                        min={1}
                                        max={30}
                                        value={count[team.id] ?? 1}
                                        onChange={(e) => setCount({ ...count, [team.id]: Math.max(1, Number(e.target.value) || 1) })}
                                        className="h-8 w-16"
                                        aria-label="Cuántas parejas agregar"
                                    />
                                    <Button size="sm" variant="outline" onClick={() => add(team)}>
                                        <Plus /> {(count[team.id] ?? 1) === 1 ? 'Pareja' : 'Parejas'}
                                    </Button>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/** Lectura previa del fixture pegado (las mismas reglas que InterclubService::parseFixture). */
function parseFixture(text: string) {
    const rows: { time: string; court: string; category: string; pair1: string; pair2: string }[] = [];
    const errors: string[] = [];
    text.split(/\r\n|\r|\n/).forEach((raw, i) => {
        const line = raw.trim();
        if (!line || /cancha\s+libre|^horario\b/i.test(line)) return;
        let parts = line
            .split(/\t|\||;/)
            .map((p) => p.trim())
            .filter(Boolean);
        if (parts.length === 4 && /\s+vs\.?\s+/i.test(parts[3])) {
            const [a, b] = parts[3].split(/\s+vs\.?\s+/i);
            parts = [parts[0], parts[1], parts[2], a.trim(), b.trim()];
        }
        if (parts.length !== 5) {
            errors.push(`Línea ${i + 1}: se esperan 5 datos.`);
            return;
        }
        const t = parts[0].match(/(\d{1,2})[:.h](\d{2})/);
        if (!t) {
            errors.push(`Línea ${i + 1}: no entiendo la hora «${parts[0]}».`);
            return;
        }
        rows.push({
            time: `${t[1].padStart(2, '0')}:${t[2]}`,
            court: parts[1].replace(/^cancha\s*/i, ''),
            category: parts[2],
            pair1: parts[3],
            pair2: parts[4],
        });
    });
    return { rows, errors };
}

function ImportDialog({ tournament, teams, onClose }: { tournament: Tournament; teams: InterclubTeam[]; onClose: () => void }) {
    const own = teams.find((t) => t.is_own);
    const form = useForm({
        team1_id: (own?.id ?? '') as number | '',
        team2_id: (teams.find((t) => !t.is_own)?.id ?? '') as number | '',
        date: tournament.starts_on,
        text: '',
    });
    const { rows, errors } = parseFixture(form.data.text);
    const name = (id: number | '') => teams.find((t) => t.id === id)?.name ?? '…';
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(route('admin.interclub.import', { tournament: tournament.slug }), {
            preserveScroll: true,
            preserveState: true,
            onSuccess: onClose,
        });
    };
    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Pegar fixture</DialogTitle>
                        <DialogDescription>
                            Una línea por partido: <strong>hora | cancha | categoría | pareja | pareja rival</strong>. Puedes copiarlo desde una
                            planilla (Excel o Google Sheets) con esas 5 columnas. Las categorías y parejas que no existan se crean solas.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <Field label="Primera pareja de cada línea" error={form.errors.team1_id}>
                            <NativeSelect value={form.data.team1_id} onChange={(e) => form.setData('team1_id', Number(e.target.value))}>
                                {teams.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Segunda pareja (rival)" error={form.errors.team2_id}>
                            <NativeSelect value={form.data.team2_id} onChange={(e) => form.setData('team2_id', Number(e.target.value))}>
                                {teams.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Día" error={form.errors.date}>
                            <Input type="date" value={form.data.date} onChange={(e) => form.setData('date', e.target.value)} />
                        </Field>
                    </div>
                    <Field label="Fixture" error={form.errors.text}>
                        <Textarea
                            rows={8}
                            value={form.data.text}
                            onChange={(e) => form.setData('text', e.target.value)}
                            placeholder={
                                '08:00 | 1 | 5ª | Felipe Ávila / Pilar Verdejo | Cristian Balbontín / Héctor Tudela\n08:00 | 2 | 5ª | Franco Aguirre / Partner | Diego Tapia / Gustavo Shele'
                            }
                            className="font-mono text-xs"
                        />
                    </Field>
                    {(rows.length > 0 || errors.length > 0) && (
                        <div className="rounded-xl border p-3 text-sm">
                            <div className="font-semibold">
                                {rows.length} partidos listos
                                {errors.length > 0 && <span className="text-destructive"> · {errors.length} líneas con problemas</span>}
                            </div>
                            {errors.slice(0, 4).map((e) => (
                                <p key={e} className="text-destructive text-xs">
                                    {e}
                                </p>
                            ))}
                            <ul className="text-muted-foreground mt-1 grid gap-0.5 text-xs">
                                {rows.slice(0, 4).map((r, i) => (
                                    <li key={i}>
                                        {r.time} · Cancha {r.court} · {r.category}: {r.pair1} ({name(form.data.team1_id)}) vs {r.pair2} (
                                        {name(form.data.team2_id)})
                                    </li>
                                ))}
                                {rows.length > 4 && <li>…</li>}
                            </ul>
                        </div>
                    )}
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || rows.length === 0 || errors.length > 0}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Cargar {rows.length} partidos
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
