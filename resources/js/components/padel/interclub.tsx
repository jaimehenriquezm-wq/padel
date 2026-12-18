import { dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Clock, MapPin } from 'lucide-react';

export type InterclubTeam = { id: number; name: string; is_own: boolean };

export type InterclubPair = {
    id: number;
    category_id: number;
    team_id: number;
    number: number;
    names: string | null;
    /** Pareja de la nómina del club (no se edita aquí). */
    from_roster: boolean;
    registration_id: number | null;
    label: string;
    /** Partidos ya asignados. */
    matches: number;
};

export type InterclubMatch = {
    id: number;
    pair1_id: number | null;
    pair2_id: number | null;
    category_id: number | null;
    label: string | null;
    team1_id: number;
    team2_id: number;
    team1_registration_id: number | null;
    team2_registration_id: number | null;
    team1_names: string | null;
    team2_names: string | null;
    pair1: string;
    pair2: string;
    scheduled_at: string | null;
    court: string | null;
    score: string | null;
    winner: 1 | 2 | null;
};

export type StandingRow = { id: number; name: string; is_own: boolean; played: number; won: number; lost: number };

export type Standings = {
    teams: StandingRow[];
    total: number;
    pending: number;
    to_win: number | null;
    need: number | null;
    decided: number | null;
};

/** Misma tabla que InterclubService::standings, calculada en el navegador (p. ej. por categoría). */
export function computeStandings(teams: InterclubTeam[], matches: InterclubMatch[]): Standings {
    const rows = teams
        .map((t) => {
            const played = matches.filter((m) => m.winner && (m.team1_id === t.id || m.team2_id === t.id));
            const won = played.filter((m) => (m.winner === 1 ? m.team1_id : m.team2_id) === t.id).length;
            return { id: t.id, name: t.name, is_own: t.is_own, played: played.length, won, lost: played.length - won };
        })
        .sort((a, b) => b.won - a.won);
    const total = matches.length;
    const out: Standings = { teams: rows, total, pending: matches.filter((m) => !m.winner).length, to_win: null, need: null, decided: null };
    if (teams.length === 2 && total > 0) {
        const toWin = Math.floor(total / 2) + 1;
        const own = rows.find((r) => r.is_own) ?? rows[0];
        out.to_win = toWin;
        out.need = Math.max(0, toWin - own.won);
        out.decided = rows.find((r) => r.won >= toWin)?.id ?? null;
    }
    return out;
}

/**
 * Marcador del interclub: con dos equipos, «Padelíssimo 5 – 2 Del Sol» y cuánto falta para ganar;
 * con más equipos, la tabla de partidos ganados.
 */
export function InterclubStandings({
    standings,
    title,
    what = 'el interclub',
    dark = false,
    className,
}: {
    standings: Standings;
    title?: string;
    /** Lo que se gana: «el interclub» o «la categoría». */
    what?: string;
    dark?: boolean;
    className?: string;
}) {
    const { teams } = standings;
    const box = cn('rounded-2xl border p-4 sm:p-5', dark ? 'border-white/15 bg-white/10 text-white' : 'bg-card shadow-xs', className);
    const muted = dark ? 'text-white/70' : 'text-muted-foreground';

    if (teams.length === 2) {
        const [a, b] = [teams.find((t) => t.is_own) ?? teams[0], teams.find((t) => !t.is_own) ?? teams[1]];
        const winner = teams.find((t) => t.id === standings.decided);
        const note =
            standings.total === 0
                ? 'Aún no hay partidos cargados.'
                : winner
                  ? `¡${winner.name} gana ${what}!`
                  : `${a.name} necesita ${standings.need} ${standings.need === 1 ? 'triunfo' : 'triunfos'} más (de ${standings.total} partidos, gana quien llegue a ${standings.to_win}).`;
        return (
            <div className={box}>
                {title && <div className={cn('mb-2 text-center text-xs font-semibold tracking-wide uppercase', muted)}>{title}</div>}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <div className="min-w-0 truncate text-right text-sm font-bold sm:text-base">{a.name}</div>
                    <div className="font-display tabular flex items-center gap-2 text-4xl font-extrabold sm:text-5xl">
                        <span className={cn(a.won > b.won && 'text-emerald-500')}>{a.won}</span>
                        <span className="opacity-40">–</span>
                        <span className={cn(b.won > a.won && 'text-rose-500')}>{b.won}</span>
                    </div>
                    <div className="min-w-0 truncate text-sm font-bold sm:text-base">{b.name}</div>
                </div>
                <p className={cn('mt-2 text-center text-xs sm:text-sm', muted)}>
                    {note}
                    {standings.pending > 0 &&
                        standings.total > 0 &&
                        (standings.pending === 1 ? ' Queda 1 por jugar.' : ` Quedan ${standings.pending} por jugar.`)}
                </p>
            </div>
        );
    }

    return (
        <div className={box}>
            <div className={cn('mb-2 text-xs font-semibold tracking-wide uppercase', muted)}>{title ?? 'Tabla por equipo'}</div>
            {teams.length < 2 ? (
                <p className={cn('text-sm', muted)}>Agrega los equipos que participan.</p>
            ) : (
                <table className="tabular w-full text-sm">
                    <thead>
                        <tr className={cn('text-[11px] uppercase', muted)}>
                            <th className="w-8 py-1 text-left">#</th>
                            <th className="py-1 text-left">Equipo</th>
                            <th className="w-12 py-1 text-center">PJ</th>
                            <th className="w-12 py-1 text-center">G</th>
                            <th className="w-12 py-1 text-center">P</th>
                        </tr>
                    </thead>
                    <tbody>
                        {teams.map((t, i) => (
                            <tr key={t.id} className={cn('border-t', dark ? 'border-white/10' : '', t.is_own && 'font-bold')}>
                                <td className="py-1.5">{i + 1}</td>
                                <td className="py-1.5">{t.name}</td>
                                <td className="py-1.5 text-center">{t.played}</td>
                                <td className="font-display py-1.5 text-center text-base font-extrabold">{t.won}</td>
                                <td className="py-1.5 text-center">{t.lost}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {standings.pending > 0 && (
                <p className={cn('mt-2 text-xs', muted)}>
                    {standings.pending === 1 ? 'Queda 1 partido por jugar.' : `Quedan ${standings.pending} partidos por jugar.`}
                </p>
            )}
        </div>
    );
}

/** Fila de un partido del interclub (lectura): pareja y equipo de cada lado, hora, cancha y resultado. */
export function InterclubMatchRow({ m, teams, children }: { m: InterclubMatch; teams: InterclubTeam[]; children?: React.ReactNode }) {
    const name = (id: number) => teams.find((t) => t.id === id)?.name ?? '';
    const side = (n: 1 | 2) => (
        <span className={cn('min-w-0', m.winner === n && 'text-emerald-600 dark:text-emerald-400')}>
            <span className="font-semibold">{n === 1 ? m.pair1 : m.pair2}</span>{' '}
            <span className="text-muted-foreground text-xs">({name(n === 1 ? m.team1_id : m.team2_id)})</span>
        </span>
    );
    return (
        <div className="flex flex-col gap-2 border-b py-3 last:border-0 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
                {m.label && <div className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">{m.label}</div>}
                <div className="flex flex-wrap items-center gap-x-2 text-sm">
                    {side(1)}
                    <span className="text-muted-foreground text-xs">vs</span>
                    {side(2)}
                </div>
                {(m.scheduled_at || m.court) && (
                    <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
                        {m.scheduled_at && (
                            <span className="flex items-center gap-1">
                                <Clock className="size-3" />
                                {dateLabel(m.scheduled_at.slice(0, 10))} {m.scheduled_at.slice(11, 16)}
                            </span>
                        )}
                        {m.court && (
                            <span className="flex items-center gap-1">
                                <MapPin className="size-3" /> Cancha {m.court}
                            </span>
                        )}
                    </div>
                )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
                {m.winner ? (
                    <span className="tabular rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                        {m.score ? m.score : `Gana ${name(m.winner === 1 ? m.team1_id : m.team2_id)}`}
                    </span>
                ) : (
                    <span className="text-muted-foreground text-xs">Por jugar</span>
                )}
                {children}
            </div>
        </div>
    );
}

/** Fixture por horario y cancha (como el afiche): horas hacia abajo, canchas hacia el lado. */
export function InterclubGrid({
    matches,
    teams,
    categories,
    onMatch,
}: {
    matches: InterclubMatch[];
    teams: InterclubTeam[];
    categories: { id: number; name: string }[];
    onMatch?: (m: InterclubMatch) => void;
}) {
    const timed = matches.filter((m) => m.scheduled_at && m.court);
    if (timed.length === 0) {
        return <p className="text-muted-foreground text-sm">Los partidos aún no tienen hora y cancha.</p>;
    }
    const courts = [...new Set(timed.map((m) => m.court as string))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    const slots = [...new Set(timed.map((m) => (m.scheduled_at as string).slice(0, 16)))].sort();
    const days = new Set(slots.map((s) => s.slice(0, 10)));
    const team = (id: number) => teams.find((t) => t.id === id)?.name ?? '';
    const cat = (id: number | null) => categories.find((c) => c.id === id)?.name ?? '';
    const strip = (label: string) => label.replace(/^Pareja \d+ · /, '');
    const untimed = matches.filter((m) => !m.scheduled_at || !m.court);

    return (
        <div className="grid gap-3">
            <div className="overflow-x-auto rounded-2xl border">
                <table className="w-full min-w-[720px] border-collapse text-xs">
                    <thead>
                        <tr className="bg-muted/60">
                            <th className="w-20 border-r px-2 py-2 text-left">Hora</th>
                            {courts.map((c) => (
                                <th key={c} className="border-r px-2 py-2 text-left last:border-r-0">
                                    Cancha {c}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {slots.map((slot) => (
                            <tr key={slot} className="border-t align-top">
                                <td className="bg-muted/30 border-r px-2 py-2 font-bold whitespace-nowrap">
                                    {days.size > 1 && <div className="text-muted-foreground font-normal">{dateLabel(slot.slice(0, 10))}</div>}
                                    {slot.slice(11, 16)}
                                </td>
                                {courts.map((c) => {
                                    const m = timed.find((x) => x.court === c && (x.scheduled_at as string).slice(0, 16) === slot);
                                    if (!m) {
                                        return (
                                            <td key={c} className="text-muted-foreground/60 border-r px-2 py-2 text-center last:border-r-0">
                                                Libre
                                            </td>
                                        );
                                    }
                                    const Wrapper = onMatch ? 'button' : 'div';
                                    return (
                                        <td key={c} className="border-r p-0 last:border-r-0">
                                            <Wrapper
                                                {...(onMatch ? { type: 'button' as const, onClick: () => onMatch(m) } : {})}
                                                className={cn('block w-full px-2 py-1.5 text-left', onMatch && 'hover:bg-accent')}
                                            >
                                                <span className="bg-ball text-ball-foreground rounded px-1 text-[10px] font-bold">
                                                    {cat(m.category_id)}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'mt-0.5 block font-semibold',
                                                        m.winner === 1 && 'text-emerald-600 dark:text-emerald-400',
                                                    )}
                                                >
                                                    {strip(m.pair1)}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'block',
                                                        m.winner === 2
                                                            ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                                            : 'text-muted-foreground',
                                                    )}
                                                >
                                                    vs {strip(m.pair2)}
                                                </span>
                                                {m.winner ? (
                                                    <span className="mt-0.5 block font-bold">
                                                        {m.score ?? 'Ganó'} · {team(m.winner === 1 ? m.team1_id : m.team2_id)}
                                                    </span>
                                                ) : null}
                                            </Wrapper>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {untimed.length > 0 && (
                <p className="text-muted-foreground text-xs">{untimed.length} partidos sin hora o cancha (ver «Por categoría»).</p>
            )}
        </div>
    );
}
