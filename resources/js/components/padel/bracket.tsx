import { cn } from '@/lib/utils';
import type { Match, MatchTeam } from '@/types';
import { Link } from '@inertiajs/react';
import { Clock, MapPin, Trophy } from 'lucide-react';

const COL = 244; // ancho de cada partido
const GAP = 52; // espacio entre rondas, donde van las líneas
const SLOT = 128; // alto que ocupa cada partido de la primera ronda
const HEAD = 52; // alto de los títulos de ronda
const META = 26; // franja de fecha y cancha de cada partido
const ROW = 38; // alto de cada pareja
const CARD = META + ROW * 2;
const R = 10;
const CHAMP = 208; // ancho de la tarjeta del campeón // radio de las curvas de las líneas

/** Ancho total que ocupa la llave (para escalarla, p. ej. en el modo TV). */
export function bracketWidth(matches: Match[]) {
    const rounds = Array.from(new Set(matches.map((m) => m.round)));
    const last = Math.max(...rounds);
    const hasChampion = matches.filter((m) => m.round === last).length === 1;
    const cols = rounds.length + (hasChampion ? 1 : 0);
    return rounds.length * COL + (cols - 1) * GAP + (hasChampion ? CHAMP : 0) + 48;
}

/** Altura (relativa al centro de la tarjeta) de la fila de una pareja. */
const rowY = (side: 1 | 2) => -CARD / 2 + META + ROW * (side - 0.5);

/** Camino de una línea con esquinas redondeadas: sale horizontal, baja o sube y entra horizontal. */
function elbow(x1: number, y1: number, x2: number, y2: number) {
    const xm = x1 + (x2 - x1) / 2;
    if (Math.abs(y2 - y1) < 1) return `M ${x1} ${y1} H ${x2}`;
    const dir = y2 > y1 ? 1 : -1;
    const r = Math.min(R, Math.abs(y2 - y1) / 2);
    return `M ${x1} ${y1} H ${xm - r} Q ${xm} ${y1} ${xm} ${y1 + dir * r} V ${y2 - dir * r} Q ${xm} ${y2} ${xm + r} ${y2} H ${x2}`;
}

/**
 * Llave de eliminación directa, estilo transmisión: panel oscuro, cada partido unido con líneas
 * a la ronda siguiente y el camino de cada ganador iluminado desde su fila hasta el campeón.
 * `matchHref` o `onMatchClick` hacen clicables los partidos.
 */
export function Bracket({
    matches,
    matchHref,
    onMatchClick,
    className,
}: {
    matches: Match[];
    matchHref?: (m: Match) => string | undefined;
    onMatchClick?: (m: Match) => void;
    className?: string;
}) {
    const rounds = Array.from(new Set(matches.map((m) => m.round))).sort((a, b) => a - b);
    if (rounds.length === 0) return null;
    const byRound = rounds.map((r) => matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position));

    const slots = Math.max(...byRound.map((l, ri) => l.length * 2 ** ri), 1);
    const bodyH = slots * SLOT;
    const final = byRound[byRound.length - 1];
    const finalMatch = final.length === 1 ? final[0] : null;
    const champion = finalMatch?.winner ? (finalMatch.winner === 1 ? finalMatch.team1 : finalMatch.team2) : null;
    const cols = byRound.length + (finalMatch ? 1 : 0);
    const width = byRound.length * COL + (cols - 1) * GAP + (finalMatch ? CHAMP : 0);
    const height = HEAD + bodyH;

    // Posición de cada partido: x de su columna, y del centro de su tramo.
    const pos = new Map<number, { x: number; y: number; ri: number; m: Match }>();
    byRound.forEach((list, ri) => {
        const step = bodyH / list.length;
        list.forEach((m, i) => pos.set(m.id, { x: ri * (COL + GAP), y: HEAD + step * (i + 0.5), ri, m }));
    });

    // Líneas: del ganador (o del centro, si no se ha jugado) a su fila en el partido siguiente.
    const lines: { d: string; won: boolean; key: string }[] = [];
    byRound.forEach((list, ri) => {
        const next = byRound[ri + 1];
        if (!next) return;
        list.forEach((m, i) => {
            const target =
                (m.next_match_id && pos.get(m.next_match_id)) ||
                pos.get(next[Math.min(next.length - 1, Math.floor((i * next.length) / list.length))]?.id ?? -1);
            const from = pos.get(m.id)!;
            if (!target) return;
            const y1 = from.y + (m.winner ? rowY(m.winner) : META / 2);
            const y2 = target.y + rowY(i % 2 === 0 ? 1 : 2);
            lines.push({ key: `${m.id}`, won: !!m.winner, d: elbow(from.x + COL, y1, target.x, y2) });
        });
    });
    if (finalMatch) {
        const from = pos.get(finalMatch.id)!;
        const y = from.y + (finalMatch.winner ? rowY(finalMatch.winner) : META / 2);
        lines.push({ key: 'champ', won: !!champion, d: elbow(from.x + COL, y, from.x + COL + GAP, from.y) });
    }

    const roundTitle = (list: Match[], ri: number) => list[0]?.round_label ?? `Ronda ${rounds[ri]}`;

    return (
        <div
            className={cn(
                // Siempre oscuro: se ve como un cuadro de transmisión, en el sitio, en el panel y en la TV.
                'dark relative overflow-hidden rounded-2xl border border-white/10 text-white shadow-lg',
                'bg-[radial-gradient(120%_90%_at_0%_0%,hsl(207_55%_16%),hsl(212_45%_8%)_60%)]',
                className,
            )}
        >
            {/* Textura de cancha muy suave */}
            <div
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                    backgroundImage: 'linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)',
                    backgroundSize: '48px 48px',
                    maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 80%)',
                }}
                aria-hidden
            />
            <div className="scrollbar-none relative overflow-x-auto p-4 sm:p-5">
                <div className="relative mx-auto" style={{ width, height }}>
                    {/* Títulos de ronda */}
                    {byRound.map((list, ri) => {
                        const isFinal = ri === byRound.length - 1 && !!finalMatch;
                        return (
                            <div key={ri} className="absolute top-0 flex justify-center" style={{ left: ri * (COL + GAP), width: COL }}>
                                <span
                                    className={cn(
                                        'rounded-full border px-3 py-1 text-[11px] font-bold tracking-[0.14em] uppercase',
                                        isFinal ? 'border-ball/60 bg-ball/15 text-ball' : 'border-white/15 bg-white/5 text-white/70',
                                    )}
                                >
                                    {roundTitle(list, ri)}
                                    {list.length > 1 && <span className="ml-1.5 font-semibold text-white/40">{list.length}</span>}
                                </span>
                            </div>
                        );
                    })}
                    {finalMatch && (
                        <div className="absolute top-0 flex justify-center" style={{ left: byRound.length * (COL + GAP), width: CHAMP }}>
                            <span className="rounded-full border border-amber-300/60 bg-amber-300/15 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-amber-200 uppercase">
                                Campeón
                            </span>
                        </div>
                    )}

                    {/* Líneas: tenues las pendientes; el camino de cada ganador, iluminado */}
                    <svg className="pointer-events-none absolute inset-0 overflow-visible" width={width} height={height} aria-hidden>
                        <defs>
                            <filter id="bracket-glow" x="-20%" y="-20%" width="140%" height="140%">
                                <feGaussianBlur stdDeviation="2.5" result="b" />
                                <feMerge>
                                    <feMergeNode in="b" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        </defs>
                        {lines
                            .sort((a, b) => Number(a.won) - Number(b.won))
                            .map((l) => (
                                <path
                                    key={l.key}
                                    d={l.d}
                                    fill="none"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    stroke={l.won ? 'var(--ball)' : 'rgba(255,255,255,0.26)'}
                                    strokeWidth={l.won ? 2.5 : 1.75}
                                    filter={l.won ? 'url(#bracket-glow)' : undefined}
                                />
                            ))}
                    </svg>

                    {/* Partidos */}
                    {Array.from(pos.values()).map(({ x, y, m }) => (
                        <div key={m.id} className="absolute" style={{ left: x, top: y - CARD / 2, width: COL }}>
                            <BracketMatch
                                match={m}
                                isFinal={m.id === finalMatch?.id}
                                href={matchHref?.(m)}
                                onClick={onMatchClick ? () => onMatchClick(m) : undefined}
                            />
                        </div>
                    ))}

                    {/* Campeón */}
                    {finalMatch && (
                        <div
                            className="absolute -translate-y-1/2"
                            style={{ left: byRound.length * (COL + GAP), top: pos.get(finalMatch.id)!.y, width: CHAMP }}
                        >
                            <ChampionCard team={champion} />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function BracketMatch({ match, isFinal, href, onClick }: { match: Match; isFinal: boolean; href?: string; onClick?: () => void }) {
    const live = match.status.value === 'in_play';
    const bye = match.status.value === 'bye';
    const court = match.court ?? match.court_label;
    const body = (
        <>
            <div className="flex h-[26px] items-center justify-between gap-2 border-b border-white/10 px-3 text-[11px] text-white/55">
                <span className="flex min-w-0 items-center gap-2.5 truncate">
                    {match.time && !live && (
                        <span className="flex items-center gap-1">
                            <Clock className="size-3" />
                            {match.day ? `${match.day} ` : ''}
                            {match.time}
                        </span>
                    )}
                    {court && (
                        <span className="flex min-w-0 items-center gap-1 truncate">
                            <MapPin className="size-3 shrink-0" />
                            {court}
                        </span>
                    )}
                    {!match.time && !court && !bye && <span className="text-white/35">Por programar</span>}
                </span>
                {live ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-rose-500 px-1.5 py-px text-[10px] font-bold text-white uppercase">
                        <span className="size-1.5 animate-pulse rounded-full bg-white" /> En vivo
                    </span>
                ) : bye ? (
                    <span className="shrink-0 font-semibold text-white/60">Pasa directo</span>
                ) : match.status.value === 'walkover' ? (
                    <span className="shrink-0 font-semibold text-amber-300">W.O.</span>
                ) : match.status.value === 'retired' ? (
                    <span className="shrink-0 font-semibold text-amber-300">Retiro</span>
                ) : null}
            </div>
            <TeamLine match={match} side={1} />
            <div className="h-px bg-white/[0.07]" />
            <TeamLine match={match} side={2} />
        </>
    );
    const cls = cn(
        'block w-full overflow-hidden rounded-xl border text-left backdrop-blur-sm transition',
        'border-white/12 bg-[hsl(212_40%_13%/0.92)] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)]',
        isFinal && 'border-ball/50 shadow-[0_0_0_1px_var(--ball),0_12px_32px_-10px_color-mix(in_oklab,var(--ball)_45%,transparent)]',
        live && 'border-rose-400/70 shadow-[0_0_0_1px_rgba(251,113,133,0.6),0_10px_30px_-10px_rgba(244,63,94,0.6)]',
        (href || onClick) && 'hover:-translate-y-0.5 hover:border-white/30',
    );
    if (href)
        return (
            <Link href={href} className={cls} preserveScroll>
                {body}
            </Link>
        );
    if (onClick)
        return (
            <button type="button" onClick={onClick} className={cls}>
                {body}
            </button>
        );
    return <div className={cls}>{body}</div>;
}

function TeamLine({ match, side }: { match: Match; side: 1 | 2 }) {
    const team = side === 1 ? match.team1 : match.team2;
    const won = match.winner === side;
    const lost = !!match.winner && !won;
    const empty = team.players.length === 0;
    const bye = match.status.value === 'bye' && empty;
    const live = match.status.value === 'in_play';

    return (
        <div className={cn('relative flex items-center gap-2 pr-2 pl-3', won && 'bg-ball/[0.09]')} style={{ height: ROW }}>
            <span className={cn('absolute inset-y-1.5 left-0 w-[3px] rounded-r-full', won ? 'bg-ball' : 'bg-transparent')} />
            <span
                className={cn(
                    'min-w-0 flex-1 truncate text-[13.5px]',
                    won ? 'font-bold text-white' : 'font-medium text-white/85',
                    lost && 'text-white/40',
                    (empty || bye) && 'font-normal text-white/35 italic',
                )}
                title={team.full}
            >
                {bye ? 'Pasa directo' : empty ? 'Por definir' : team.name}
            </span>
            <span className="flex shrink-0 gap-0.5">
                {match.score.map((set, i) => {
                    const mine = set[side - 1];
                    const other = set[side === 1 ? 1 : 0];
                    const setWon = mine !== null && other !== null && mine > other;
                    const current = live && i === match.score.length - 1;
                    return (
                        <span
                            key={i}
                            className={cn(
                                'tabular flex h-6 min-w-6 items-center justify-center rounded-md px-1 font-mono text-[13px]',
                                setWon ? 'bg-ball text-ball-foreground font-bold' : 'bg-white/[0.06] text-white/50',
                                current && 'ring-1 ring-rose-400',
                            )}
                        >
                            {mine ?? '–'}
                        </span>
                    );
                })}
            </span>
        </div>
    );
}

function ChampionCard({ team }: { team: MatchTeam | null }) {
    if (!team)
        return (
            <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-white/15 px-4 py-4 text-white/50">
                <Trophy className="size-8 shrink-0 opacity-40" />
                <div className="min-w-0">
                    <div className="text-[11px] font-semibold tracking-wide uppercase">Por definir</div>
                    <div className="leading-tight font-semibold">Ganador de la final</div>
                </div>
            </div>
        );
    const names = (team.full || team.name).split(' / ');
    return (
        <div className="relative overflow-hidden rounded-2xl border border-amber-300/70 bg-gradient-to-br from-amber-300/25 via-amber-400/10 to-transparent px-4 py-4 shadow-[0_0_40px_-8px_rgba(251,191,36,0.55)]">
            <div className="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full bg-amber-300/25 blur-2xl" aria-hidden />
            <div className="relative flex items-center gap-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-amber-500 text-amber-950 shadow-lg">
                    <Trophy className="size-6" />
                </span>
                <div className="min-w-0">
                    <div className="text-[11px] font-bold tracking-[0.14em] text-amber-200 uppercase">Campeones</div>
                    {names.map((n) => (
                        <div key={n} className="font-display truncate text-[15px] leading-tight font-bold text-white" title={n}>
                            {n}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
