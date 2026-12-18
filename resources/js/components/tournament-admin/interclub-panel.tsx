import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { Field, NativeSelect } from '@/components/padel/field';
import { computeStandings, InterclubMatchRow, InterclubStandings, type InterclubMatch, type InterclubTeam } from '@/components/padel/interclub';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { router, useForm } from '@inertiajs/react';
import { Check, Loader2, Pencil, Plus, Shield, Swords, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { ACTIVE_REG, type CategoryData } from './types';

/** Equipos (clubes) del interclub: el del club viene solo; se agregan los demás. */
export function InterclubTeams({ tournament, teams }: { tournament: Tournament; teams: InterclubTeam[] }) {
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
            <div className="flex items-center gap-2 font-bold">
                <Shield className="size-4" /> Equipos ({teams.length})
            </div>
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
}: {
    tournament: Tournament;
    category: CategoryData;
    matches: InterclubMatch[];
    teams: InterclubTeam[];
}) {
    const [editing, setEditing] = useState<InterclubMatch | 'new' | null>(null);
    const [scoring, setScoring] = useState<InterclubMatch | null>(null);
    const mine = matches.filter((m) => m.category_id === category.id);

    return (
        <div className="grid gap-4">
            {mine.length > 0 && <InterclubStandings standings={computeStandings(teams, mine)} title={category.name} what="la categoría" />}

            <div className="flex items-center justify-between gap-2">
                <p className="text-muted-foreground text-sm">
                    Arma los cruces a mano: cada partido es una pareja de un equipo contra una pareja de otro. Las de otros clubes van sólo con
                    nombres.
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
    match,
    next,
    onClose,
}: {
    tournament: Tournament;
    category: CategoryData;
    teams: InterclubTeam[];
    match: InterclubMatch | null;
    next: number;
    onClose: () => void;
}) {
    const pairs = category.registrations.filter((r) => ACTIVE_REG.includes(r.status.value));
    const own = teams.find((t) => t.is_own);
    const form = useForm({
        category_id: category.id as number,
        label: match?.label ?? `Partido ${next}`,
        team1_id: (match?.team1_id ?? own?.id ?? '') as number | '',
        team2_id: (match?.team2_id ?? teams.find((t) => !t.is_own)?.id ?? '') as number | '',
        team1_registration_id: (match?.team1_registration_id ?? '') as number | '',
        team2_registration_id: (match?.team2_registration_id ?? '') as number | '',
        team1_names: match?.team1_names ?? '',
        team2_names: match?.team2_names ?? '',
        scheduled_at: match?.scheduled_at ?? `${tournament.starts_on}T`,
        court: match?.court ?? '',
    });
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            team1_registration_id: d.team1_registration_id || null,
            team2_registration_id: d.team2_registration_id || null,
            scheduled_at: d.scheduled_at && d.scheduled_at.length >= 16 ? d.scheduled_at : null,
        }));
        const opts = { preserveScroll: true, preserveState: true, onSuccess: onClose };
        if (match) form.put(route('admin.interclub.matches.update', { match: match.id }), opts);
        else form.post(route('admin.interclub.matches.store', { tournament: tournament.slug }), opts);
    };

    const side = (n: 1 | 2) => {
        const teamKey = n === 1 ? 'team1_id' : 'team2_id';
        const regKey = n === 1 ? 'team1_registration_id' : 'team2_registration_id';
        const namesKey = n === 1 ? 'team1_names' : 'team2_names';
        const team = teams.find((t) => t.id === form.data[teamKey]);
        return (
            <div className="grid gap-2 rounded-xl border p-3">
                <Field label={n === 1 ? 'Equipo' : 'Contra el equipo'} error={form.errors[teamKey]}>
                    <NativeSelect
                        value={form.data[teamKey]}
                        onChange={(e) => form.setData((d) => ({ ...d, [teamKey]: e.target.value ? Number(e.target.value) : '', [regKey]: '' }))}
                    >
                        <option value="">Elige…</option>
                        {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
                {team?.is_own && pairs.length > 0 && (
                    <NativeSelect
                        value={form.data[regKey]}
                        onChange={(e) => form.setData(regKey, e.target.value ? Number(e.target.value) : '')}
                        aria-label="Pareja de la nómina"
                    >
                        <option value="">Pareja de la nómina…</option>
                        {pairs.map((r) => (
                            <option key={r.id} value={r.id}>
                                {r.name}
                            </option>
                        ))}
                    </NativeSelect>
                )}
                {!form.data[regKey] && (
                    <Input
                        value={form.data[namesKey]}
                        onChange={(e) => form.setData(namesKey, e.target.value)}
                        placeholder="Nombres de la pareja (ej.: Pérez / Soto)"
                    />
                )}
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

function ResultDialog({ match, teams, onClose }: { match: InterclubMatch; teams: InterclubTeam[]; onClose: () => void }) {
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
