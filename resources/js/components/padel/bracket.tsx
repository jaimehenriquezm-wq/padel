import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { MatchCard } from './match-card';

/**
 * Llave de eliminación directa. Agrupa por ronda y dibuja los conectores entre partidos.
 * `matchHref` o `onMatchClick` hacen clicables los partidos.
 */
export function Bracket({ matches, matchHref, onMatchClick, className }: { matches: Match[]; matchHref?: (m: Match) => string | undefined; onMatchClick?: (m: Match) => void; className?: string }) {
    const rounds = Array.from(new Set(matches.map((m) => m.round))).sort((a, b) => a - b);
    if (rounds.length === 0) return null;
    const byRound = rounds.map((r) => matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position));
    const firstCount = byRound[0].length;
    const height = Math.max(firstCount, 1) * 116;

    return (
        <div className={cn('scrollbar-none -mx-4 overflow-x-auto px-4 pb-2', className)}>
            <div className="flex min-w-max gap-0">
                {byRound.map((list, ri) => {
                    const pairs: Match[][] = [];
                    for (let i = 0; i < list.length; i += 2) pairs.push(list.slice(i, i + 2));
                    const isLast = ri === byRound.length - 1;
                    return (
                        <div key={ri} className="flex w-64 flex-col">
                            <div className="mb-3 px-5 text-center text-xs font-bold tracking-wider text-muted-foreground uppercase">{list[0]?.round_label ?? `Ronda ${rounds[ri]}`}</div>
                            <div className="flex flex-col" style={{ height }}>
                                {pairs.map((pair, pi) => (
                                    <div key={pi} className="relative flex flex-1 flex-col">
                                        {pair.map((m) => (
                                            <div key={m.id} className="relative flex flex-1 items-center px-5">
                                                {/* conector entrante */}
                                                {ri > 0 && <span className="absolute top-1/2 left-0 h-px w-5 bg-border" />}
                                                {/* conector saliente */}
                                                {!isLast && <span className="absolute top-1/2 right-0 h-px w-5 bg-border" />}
                                                <MatchCard
                                                    match={m}
                                                    compact
                                                    href={matchHref?.(m)}
                                                    onClick={onMatchClick ? () => onMatchClick(m) : undefined}
                                                    label={m.time ? undefined : ' '}
                                                    className={cn('w-full', isLast && m.winner && 'ring-2 ring-ball')}
                                                />
                                            </div>
                                        ))}
                                        {/* línea vertical que une la pareja */}
                                        {!isLast && pair.length === 2 && <span className="absolute top-1/4 right-0 bottom-1/4 w-px bg-border" />}
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
