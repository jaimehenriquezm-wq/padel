import { Bracket } from '@/components/padel/bracket';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { MatchCard } from '@/components/padel/match-card';
import { SectionTitle } from '@/components/padel/page-header';
import { IndividualTable, StandingsTable } from '@/components/padel/standings-table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { router, usePage } from '@inertiajs/react';
import { GitBranch, History, Info, Loader2, Shuffle, SkipForward, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { GroupRestrictionsPanel } from './group-restrictions';
import { RoundControl } from './round-control';
import { ACTIVE_REG, type CategoryData, type GroupRestrictions, keep, type ShowProps } from './types';

const DRAW_TYPES: Record<string, string> = {
    groups_knockout: 'Sorteo de grupos',
    knockout: 'Sorteo de llave',
    round_robin: 'Sorteo todos contra todos',
    americano: 'Sorteo de americano',
    mexicano: 'Sorteo de mexicano',
    fixed_americano: 'Sorteo de americano por parejas',
    bracket: 'Llave final',
    mexicano_round: 'Nueva ronda de mexicano',
};

export function DrawPanel({
    category,
    onMatch,
    restrictions,
}: {
    category: CategoryData;
    onMatch: (m: Match) => void;
    /** Choques de restricciones de sus grupos (vacío si no hay). */
    restrictions?: GroupRestrictions[];
}) {
    const [courts, setCourts] = useState<number | ''>('');
    const [courtIds, setCourtIds] = useState<number[]>([]);
    const clubCourts = usePage<{ courts: ShowProps['courts'] }>().props.courts;
    const [busy, setBusy] = useState<string | null>(null);
    const active = category.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).length;
    const individual = category.is_individual;
    const timed = category.is_points && category.match_format.mode === 'time';
    const preview = category.knockout_preview;
    const post = (name: string, data: Record<string, number | number[]> = {}) => {
        setBusy(name);
        router.post(route(name, { category: category.id }), data, { ...keep, onFinish: () => setBusy(null) });
    };

    if (!category.has_draw) {
        const min = individual ? 4 : 2;
        return (
            <div className="bg-court-pattern relative overflow-hidden rounded-3xl px-6 py-12 text-center text-white sm:py-16">
                <div className="bg-ball text-ball-foreground shadow-ball/30 mx-auto flex size-16 items-center justify-center rounded-2xl shadow-lg">
                    <Shuffle className="size-8" />
                </div>
                <h3 className="font-display mt-5 text-2xl font-extrabold sm:text-3xl">Listo para sortear</h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-white/70">
                    {active}{' '}
                    {individual
                        ? active === 1
                            ? 'jugador inscrito'
                            : 'jugadores inscritos'
                        : active === 1
                          ? 'pareja inscrita'
                          : 'parejas inscritas'}{' '}
                    (confirmadas o preinscritas). El sorteo respeta las cabezas de serie y publica el cuadro al instante en la página del torneo.
                </p>
                {preview && <p className="mx-auto mt-3 max-w-md text-sm font-semibold text-white/90">{preview.text}</p>}
                {category.is_points && (
                    <div className="mx-auto mt-5 grid max-w-md gap-2 rounded-xl bg-white/10 p-3 text-left text-sm">
                        <div className="flex items-center gap-2 pl-1">
                            <span className="flex-1">Canchas disponibles</span>
                            <Input
                                type="number"
                                min={1}
                                value={courtIds.length || courts}
                                disabled={courtIds.length > 0}
                                onChange={(e) => setCourts(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                                placeholder="Auto"
                                className="h-9 w-20 border-white/20 bg-white/10 text-center text-white placeholder:text-white/50"
                            />
                        </div>
                        {clubCourts.length > 0 && (
                            <div className="pl-1">
                                <div className="mb-1.5 text-xs text-white/70">
                                    O elige las canchas: «Cancha 1» será la primera que marques. Cada ronda los partidos rotan de cancha.
                                </div>
                                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                                    {clubCourts.map((ct) => (
                                        <label key={ct.id} className="flex cursor-pointer items-center gap-2">
                                            <Checkbox
                                                checked={courtIds.includes(ct.id)}
                                                onCheckedChange={(v) => setCourtIds((ids) => (v ? [...ids, ct.id] : ids.filter((x) => x !== ct.id)))}
                                                className="border-white/40"
                                            />
                                            <span>
                                                {ct.name}
                                                {courtIds.includes(ct.id) && (
                                                    <span className="ml-1 text-xs text-white/60">(Cancha {courtIds.indexOf(ct.id) + 1})</span>
                                                )}
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
                <Button
                    size="lg"
                    className="bg-ball text-ball-foreground hover:bg-ball/90 mt-6 h-12 px-8 text-base font-bold"
                    disabled={active < min || !!busy}
                    onClick={() => post('admin.categories.draw', courtIds.length ? { court_ids: courtIds } : courts ? { courts } : {})}
                >
                    {busy ? <Loader2 className="animate-spin" /> : <Shuffle />} Sortear ahora
                </Button>
                {active < min && <p className="mt-3 text-xs text-white/60">Se necesitan al menos {min} inscritos para sortear.</p>}
            </div>
        );
    }

    const groupMatches = category.matches.filter((m) => m.stage === 'group');
    const knockout = category.matches.filter((m) => m.stage === 'knockout');
    const consolation = category.matches.filter((m) => m.stage === 'consolation');
    const americano = category.matches.filter((m) => m.stage === 'americano');
    const rounds = Array.from(new Set(americano.map((m) => m.round))).sort((a, b) => a - b);
    const lastRound = rounds[rounds.length - 1];
    const lastRoundDone = americano.filter((m) => m.round === lastRound).every((m) => m.done);
    const isMexicano = category.format.value === 'mexicano';
    const singleGroup = category.groups.length === 1;

    return (
        <div className="grid gap-8">
            {category.group_stage_done && !category.has_knockout && (
                <div className="border-ball bg-ball/10 flex flex-col items-start gap-4 rounded-2xl border-2 p-5 sm:flex-row sm:items-center">
                    <div className="bg-ball text-ball-foreground flex size-12 shrink-0 items-center justify-center rounded-xl">
                        <GitBranch className="size-6" />
                    </div>
                    <div className="flex-1">
                        <div className="font-display text-lg font-bold">¡Terminó la fase de grupos!</div>
                        <p className="text-muted-foreground text-sm">
                            Genera la llave final con los {category.qualifiers_per_group} primeros de cada grupo, sin cruces del mismo grupo en
                            primera ronda. Los clasificados se ordenan por rendimiento en su grupo: los mejores 1º pasan directo si hay cupos libres.
                        </p>
                        {preview && <p className="mt-1 text-sm font-semibold">{preview.text}</p>}
                    </div>
                    <Button size="lg" onClick={() => post('admin.categories.knockout')} disabled={!!busy}>
                        {busy ? <Loader2 className="animate-spin" /> : <GitBranch />} Generar llave final
                    </Button>
                </div>
            )}

            {knockout.length > 0 && (
                <section>
                    <SectionTitle
                        action={
                            category.format.value === 'groups_knockout' &&
                            ![...knockout, ...consolation].some((m) => m.status.value === 'in_play' || (m.done && m.status.value !== 'bye')) && (
                                <ConfirmAction
                                    size="sm"
                                    variant="ghost"
                                    className="text-muted-foreground hover:text-destructive"
                                    title="Borrar llave final"
                                    description="Se eliminan los partidos de la llave final (y de consolación) con sus horarios. La fase de grupos no se toca: corrige sus resultados y vuelve a generar la llave."
                                    href={route('admin.categories.knockout.reset', { category: category.id })}
                                    destructive
                                    confirmLabel="Borrar llave final"
                                >
                                    <Trash2 /> Borrar llave final
                                </ConfirmAction>
                            )
                        }
                    >
                        Llave final
                    </SectionTitle>
                    <Bracket matches={knockout} onMatchClick={onMatch} />
                </section>
            )}

            {consolation.length > 0 && (
                <section>
                    <SectionTitle>Consolación</SectionTitle>
                    <Bracket matches={consolation} onMatchClick={onMatch} />
                </section>
            )}

            {timed && <RoundControl category={category} matches={category.format.value === 'fixed_americano' ? groupMatches : americano} />}

            {!singleGroup && category.groups.length > 0 && !category.has_knockout && restrictions && (
                <GroupRestrictionsPanel category={category} report={restrictions} />
            )}

            {category.groups.length > 0 && (
                <section>
                    <SectionTitle>{singleGroup ? 'Tabla' : 'Fase de grupos'}</SectionTitle>
                    {preview && !category.has_knockout && !category.group_stage_done && (
                        <p className="text-muted-foreground -mt-1 mb-3 flex items-center gap-1.5 text-sm">
                            <Info className="size-4 shrink-0" /> {preview.text}
                        </p>
                    )}
                    <div className={cn('grid gap-5', !singleGroup && 'lg:grid-cols-2 2xl:grid-cols-3')}>
                        {category.groups.map((g) => {
                            const list = groupMatches.filter((m) => m.group === g.name);
                            const done = list.filter((m) => m.done).length;
                            return (
                                <div key={g.id} className="grid content-start gap-3">
                                    <StandingsTable
                                        rows={g.standings}
                                        pointsBased={category.is_points}
                                        qualifiers={category.format.value === 'groups_knockout' ? category.qualifiers_per_group : 0}
                                        title={
                                            <span className="flex items-center justify-between">
                                                <span>{singleGroup ? category.name : g.name}</span>
                                                <span className="text-xs font-medium text-white/60">
                                                    {done}/{list.length} jugados
                                                </span>
                                            </span>
                                        }
                                    />
                                    <div className={cn('grid gap-2', singleGroup ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2')}>
                                        {list.map((m) => (
                                            <MatchCard key={m.id} match={m} compact onClick={() => onMatch(m)} label={`Fecha ${m.round}`} />
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {americano.length > 0 && (
                <section className="grid gap-5 xl:grid-cols-[1fr_24rem]">
                    <div className="grid content-start gap-5">
                        {isMexicano && (
                            <div className="bg-card flex flex-wrap items-center gap-3 rounded-2xl border p-4">
                                <div className="min-w-0 flex-1">
                                    <div className="font-semibold">
                                        Ronda {lastRound}
                                        {category.rounds ? ` de ${category.rounds}` : ''}
                                    </div>
                                    <div className="text-muted-foreground text-xs">
                                        {lastRoundDone
                                            ? 'Ronda completa: arma la siguiente según la tabla.'
                                            : 'Carga todos los resultados de la ronda para generar la siguiente.'}
                                    </div>
                                </div>
                                <Input
                                    type="number"
                                    min={1}
                                    value={courts}
                                    onChange={(e) => setCourts(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                                    placeholder="Canchas"
                                    className="h-9 w-24 text-center"
                                    aria-label="Canchas disponibles"
                                />
                                <Button
                                    onClick={() => post('admin.categories.round', courts ? { courts } : {})}
                                    disabled={!lastRoundDone || !!busy || (!!category.rounds && lastRound >= category.rounds)}
                                >
                                    {busy ? <Loader2 className="animate-spin" /> : <SkipForward />} Siguiente ronda
                                </Button>
                            </div>
                        )}
                        {[...rounds].reverse().map((r) => {
                            const list = americano.filter((m) => m.round === r);
                            return (
                                <div key={r}>
                                    <div className="text-muted-foreground mb-2 flex items-center gap-2 text-xs font-bold tracking-wider uppercase">
                                        Ronda {r}
                                        <span className="bg-border h-px flex-1" />
                                        {list.every((m) => m.done) && <span className="text-emerald-600">Completa</span>}
                                    </div>
                                    <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                                        {list.map((m) => (
                                            <MatchCard key={m.id} match={m} compact onClick={() => onMatch(m)} label={`Partido ${m.position}`} />
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    {category.individual.length > 0 && (
                        <div className="xl:sticky xl:top-4 xl:self-start">
                            <SectionTitle>Tabla individual</SectionTitle>
                            <IndividualTable rows={category.individual} />
                        </div>
                    )}
                </section>
            )}

            <div className="flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
                        <History className="size-3.5" /> Historial de sorteos
                    </div>
                    {category.draws.length === 0 ? (
                        <p className="text-muted-foreground text-sm">Sin registros.</p>
                    ) : (
                        <ul className="space-y-1 text-sm">
                            {category.draws.map((d) => (
                                <li key={d.id} className="flex flex-wrap gap-x-2">
                                    <span className="font-medium">{DRAW_TYPES[d.type] ?? d.type}</span>
                                    <span className="text-muted-foreground">
                                        {d.at}
                                        {d.performer && ` · ${d.performer}`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <ConfirmAction
                    variant="outline"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive shrink-0"
                    title="Borrar el sorteo"
                    description="Se eliminan todos los partidos de la categoría, con sus resultados y horarios. Las inscripciones se mantienen y podrás volver a sortear."
                    href={route('admin.categories.reset', { category: category.id })}
                    destructive
                    confirmLabel="Borrar sorteo"
                >
                    <Trash2 /> Borrar sorteo
                </ConfirmAction>
            </div>
        </div>
    );
}
