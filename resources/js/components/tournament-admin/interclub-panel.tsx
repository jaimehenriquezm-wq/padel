import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { Field, NativeSelect } from '@/components/padel/field';
import { InterclubMatchRow, InterclubScoreboard, type InterclubMatch, type Scoreboard } from '@/components/padel/interclub';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { useForm } from '@inertiajs/react';
import { Loader2, Pencil, Plus, Swords, Trash2, Trophy } from 'lucide-react';
import { useState } from 'react';
import { ACTIVE_REG, type CategoryData } from './types';

/** Partidos del interclub de una categoría, cargados a mano, con su marcador. */
export function InterclubPanel({
    tournament,
    category,
    matches,
    board,
    clubName,
}: {
    tournament: Tournament;
    category: CategoryData;
    matches: InterclubMatch[];
    board: Scoreboard;
    clubName: string;
}) {
    const [editing, setEditing] = useState<InterclubMatch | 'new' | null>(null);
    const [scoring, setScoring] = useState<InterclubMatch | null>(null);
    const mine = matches.filter((m) => m.category_id === category.id);
    const catBoard: Scoreboard = (() => {
        const us = mine.filter((m) => m.winner === 'us').length;
        const them = mine.filter((m) => m.winner === 'them').length;
        const toWin = Math.floor(mine.length / 2) + 1;
        return {
            us,
            them,
            pending: mine.length - us - them,
            total: mine.length,
            to_win: toWin,
            need: Math.max(0, toWin - us),
            decided: mine.length === 0 ? null : us >= toWin ? 'us' : them >= toWin ? 'them' : null,
        };
    })();

    return (
        <div className="grid gap-4">
            {board.total > 0 && (
                <div className="text-muted-foreground flex items-center gap-2 text-sm">
                    <Trophy className="size-4 text-amber-500" /> Marcador general del interclub: {clubName} {board.us} – {board.them}{' '}
                    {tournament.rival_club || 'Rival'}
                </div>
            )}
            {mine.length > 0 && (
                <InterclubScoreboard
                    board={catBoard}
                    what="la categoría"
                    club={`${clubName} · ${category.name}`}
                    rival={tournament.rival_club ?? null}
                />
            )}

            <div className="flex items-center justify-between gap-2">
                <p className="text-muted-foreground text-sm">
                    Carga cada partido con la pareja del club y la pareja rival (sólo sus nombres). El cuadro lo define el club local.
                </p>
                <Button onClick={() => setEditing('new')} className="shrink-0">
                    <Plus /> Agregar partido
                </Button>
            </div>

            {mine.length === 0 ? (
                <EmptyState
                    icon={Swords}
                    title="Sin partidos en esta categoría"
                    description="Agrega los cruces cuando el club local los envíe; después anotas los resultados y el marcador se actualiza solo."
                />
            ) : (
                <div className="bg-card rounded-2xl border px-4">
                    {mine.map((m) => (
                        <InterclubMatchRow key={m.id} m={m} rival={null}>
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
                                description={`${m.our_name} vs ${m.rival_names}. Si tenía resultado, deja de contar en el marcador.`}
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
                    match={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                />
            )}
            {scoring && (
                <ResultDialog
                    key={scoring.id}
                    match={scoring}
                    clubName={clubName}
                    rival={tournament.rival_club ?? null}
                    onClose={() => setScoring(null)}
                />
            )}
        </div>
    );
}

function MatchDialog({
    tournament,
    category,
    match,
    onClose,
}: {
    tournament: Tournament;
    category: CategoryData;
    match: InterclubMatch | null;
    onClose: () => void;
}) {
    const pairs = category.registrations.filter((r) => ACTIVE_REG.includes(r.status.value));
    const form = useForm({
        category_id: category.id as number,
        registration_id: (match?.registration_id ?? '') as number | '',
        our_names: match?.our_names ?? '',
        rival_names: match?.rival_names ?? '',
        scheduled_at: match?.scheduled_at ?? (tournament.starts_on ? `${tournament.starts_on}T` : ''),
        court: match?.court ?? '',
    });
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            registration_id: d.registration_id || null,
            scheduled_at: d.scheduled_at && d.scheduled_at.length >= 16 ? d.scheduled_at : null,
        }));
        const opts = { preserveScroll: true, preserveState: true, onSuccess: onClose };
        if (match) form.put(route('admin.interclub.matches.update', { match: match.id }), opts);
        else form.post(route('admin.interclub.matches.store', { tournament: tournament.slug }), opts);
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>{match ? 'Editar partido' : 'Agregar partido'}</DialogTitle>
                        <DialogDescription>{category.full_name}</DialogDescription>
                    </DialogHeader>
                    <Field label="Pareja del club" error={form.errors.registration_id}>
                        <NativeSelect
                            value={form.data.registration_id}
                            onChange={(e) => form.setData('registration_id', e.target.value ? Number(e.target.value) : '')}
                        >
                            <option value="">{pairs.length ? 'Elige la pareja…' : 'Sin parejas en la nómina'}</option>
                            {pairs.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.name}
                                </option>
                            ))}
                            <option value="">Otra (escribir nombres)</option>
                        </NativeSelect>
                        {!form.data.registration_id && (
                            <Input
                                value={form.data.our_names}
                                onChange={(e) => form.setData('our_names', e.target.value)}
                                placeholder="Nombres, si no está en la nómina (opcional)"
                            />
                        )}
                    </Field>
                    <Field label={`Pareja rival${tournament.rival_club ? ` (${tournament.rival_club})` : ''}`} error={form.errors.rival_names}>
                        <Input
                            value={form.data.rival_names}
                            onChange={(e) => form.setData('rival_names', e.target.value)}
                            placeholder="Ej.: Pérez / Soto"
                            autoFocus={!match}
                        />
                    </Field>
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
                        <Button type="submit" disabled={form.processing || !form.data.rival_names.trim()}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {match ? 'Guardar' : 'Agregar'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function ResultDialog({ match, clubName, rival, onClose }: { match: InterclubMatch; clubName: string; rival: string | null; onClose: () => void }) {
    const form = useForm({ score: match.score ?? '', winner: match.winner as 'us' | 'them' | null });
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(route('admin.interclub.matches.result', { match: match.id }), { preserveScroll: true, preserveState: true, onSuccess: onClose });
    };
    // Ganador sugerido según los sets escritos (el primer número es del club).
    const sets = [...form.data.score.matchAll(/(\d{1,2})\s*[-–/]\s*(\d{1,2})/g)];
    const ours = sets.filter((s) => Number(s[1]) > Number(s[2])).length;
    const theirs = sets.filter((s) => Number(s[2]) > Number(s[1])).length;
    const fromSets = sets.length && ours !== theirs ? (ours > theirs ? 'us' : 'them') : null;
    const winner = form.data.winner ?? fromSets;

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Resultado</DialogTitle>
                        <DialogDescription>
                            {match.our_name} vs {match.rival_names}
                        </DialogDescription>
                    </DialogHeader>
                    <Field
                        label="Sets (primero los games del club)"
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
                        {(['us', 'them'] as const).map((w) => (
                            <button
                                key={w}
                                type="button"
                                onClick={() => form.setData('winner', w)}
                                className={cn(
                                    'rounded-xl border px-3 py-2.5 text-sm font-semibold transition',
                                    winner === w
                                        ? w === 'us'
                                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                                            : 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300'
                                        : 'hover:bg-accent',
                                )}
                            >
                                Gana {w === 'us' ? clubName : rival || 'el rival'}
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
