import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { Trophy } from 'lucide-react';
import { MatchCard } from './match-card';

const COL = 236; // ancho de cada tarjeta
const GAP = 64; // espacio entre rondas, donde van las líneas
const SLOT = 118; // alto que ocupa cada partido de la primera ronda
const HEAD = 34; // alto de los títulos de ronda

/**
 * Llave de eliminación directa dibujada como embudo: cada partido se une con líneas al partido
 * de la ronda siguiente, y el camino del ganador se pinta en color. Al final, el campeón.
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
    const width = cols * COL + (cols - 1) * GAP;

    // Posición de cada partido: x de su columna, y del centro de su tramo.
    const pos = new Map<number, { x: number; y: number; ri: number; m: Match }>();
    byRound.forEach((list, ri) => {
        const step = bodyH / list.length;
        list.forEach((m, i) => pos.set(m.id, { x: ri * (COL + GAP), y: HEAD + step * (i + 0.5), ri, m }));
    });

    // Líneas: de cada partido al siguiente (por next_match_id o, si no viene, por posición).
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
            const x1 = from.x + COL;
            const x2 = target.x;
            const xm = x1 + GAP / 2;
            lines.push({ key: `${m.id}`, won: !!m.winner, d: `M ${x1} ${from.y} H ${xm} V ${target.y} H ${x2}` });
        });
    });
    if (finalMatch) {
        const from = pos.get(finalMatch.id)!;
        lines.push({ key: 'champ', won: !!champion, d: `M ${from.x + COL} ${from.y} H ${from.x + COL + GAP}` });
    }

    return (
        <div className={cn('scrollbar-none -mx-4 overflow-x-auto px-4 pb-2', className)}>
            <div className="relative" style={{ width, height: HEAD + bodyH }}>
                {/* Títulos de ronda */}
                {byRound.map((list, ri) => (
                    <div
                        key={ri}
                        className="text-muted-foreground absolute top-0 text-center text-xs font-bold tracking-wider uppercase"
                        style={{ left: ri * (COL + GAP), width: COL }}
                    >
                        {list[0]?.round_label ?? `Ronda ${rounds[ri]}`}
                    </div>
                ))}
                {finalMatch && (
                    <div
                        className="text-muted-foreground absolute top-0 text-center text-xs font-bold tracking-wider uppercase"
                        style={{ left: byRound.length * (COL + GAP), width: COL }}
                    >
                        Campeón
                    </div>
                )}

                {/* Líneas del embudo: grises las pendientes, en color las ya definidas */}
                <svg className="pointer-events-none absolute inset-0" width={width} height={HEAD + bodyH} aria-hidden>
                    {lines
                        .sort((a, b) => Number(a.won) - Number(b.won))
                        .map((l) => (
                            <path
                                key={l.key}
                                d={l.d}
                                fill="none"
                                strokeLinejoin="round"
                                className={l.won ? 'dark:stroke-ball stroke-lime-500' : 'stroke-slate-300 dark:stroke-slate-600'}
                                strokeWidth={l.won ? 3 : 2}
                            />
                        ))}
                </svg>

                {/* Partidos */}
                {Array.from(pos.values()).map(({ x, y, m }) => (
                    <div key={m.id} className="absolute -translate-y-1/2" style={{ left: x, top: y, width: COL }}>
                        <MatchCard
                            match={m}
                            compact
                            href={matchHref?.(m)}
                            onClick={onMatchClick ? () => onMatchClick(m) : undefined}
                            label={m.time ? undefined : ' '}
                            className="bg-card w-full"
                        />
                    </div>
                ))}

                {/* Campeón */}
                {finalMatch && (
                    <div
                        className="absolute -translate-y-1/2"
                        style={{ left: byRound.length * (COL + GAP), top: pos.get(finalMatch.id)!.y, width: COL }}
                    >
                        <div
                            className={cn(
                                'flex items-center gap-3 rounded-xl border-2 px-4 py-3',
                                champion ? 'bg-ball/15 dark:border-ball border-lime-500' : 'text-muted-foreground border-dashed',
                            )}
                        >
                            <Trophy className={cn('size-7 shrink-0', champion ? 'dark:text-ball text-lime-600' : 'opacity-40')} />
                            <div className="min-w-0">
                                <div className="text-[11px] font-semibold tracking-wide uppercase opacity-70">
                                    {champion ? 'Campeones' : 'Por definir'}
                                </div>
                                <div className="truncate font-bold" title={champion?.full}>
                                    {champion?.name ?? 'Ganador de la final'}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
