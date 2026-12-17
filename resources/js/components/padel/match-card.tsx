import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { Link } from '@inertiajs/react';
import { Clock, MapPin, Trophy } from 'lucide-react';
import { LiveBadge } from './enum-badge';

function TeamRow({ match, side, compact }: { match: Match; side: 1 | 2; compact?: boolean }) {
    const team = side === 1 ? match.team1 : match.team2;
    const won = match.winner === side;
    const lost = match.winner && match.winner !== side;
    const live = match.status.value === 'in_play';
    const empty = team.players.length === 0;
    const bye = match.status.value === 'bye' && empty;

    return (
        <div className={cn('flex items-center gap-2 px-3', compact ? 'h-8' : 'h-10', won && 'bg-ball/15 dark:bg-ball/10')}>
            <div
                className={cn(
                    'min-w-0 flex-1 truncate text-sm',
                    won ? 'font-bold' : 'font-medium',
                    lost && 'text-muted-foreground',
                    empty && 'text-muted-foreground italic',
                )}
                title={team.full}
            >
                {bye ? 'Pasa directo' : empty ? 'Por definir' : team.name}
            </div>
            {won && <Trophy className="dark:text-ball size-3.5 shrink-0 text-lime-600" />}
            <div className="flex shrink-0 gap-1">
                {match.score.map((set, i) => {
                    const mine = set[side - 1];
                    const other = set[side === 1 ? 1 : 0];
                    const setWon = mine !== null && other !== null && mine > other;
                    const isLast = i === match.score.length - 1;
                    return (
                        <span
                            key={i}
                            className={cn(
                                'tabular flex w-6 items-center justify-center rounded font-mono text-sm',
                                compact ? 'h-6' : 'h-7',
                                setWon
                                    ? 'bg-court dark:bg-primary dark:text-primary-foreground font-bold text-white'
                                    : 'bg-muted text-muted-foreground',
                                live && isLast && 'ring-2 ring-rose-500',
                            )}
                        >
                            {mine ?? '–'}
                        </span>
                    );
                })}
            </div>
        </div>
    );
}

/** Tarjeta de partido con marcador por set. `href` la vuelve un enlace al detalle. */
export function MatchCard({
    match,
    href,
    onClick,
    compact = false,
    showMeta = true,
    className,
    label,
}: {
    match: Match;
    href?: string;
    onClick?: () => void;
    compact?: boolean;
    showMeta?: boolean;
    className?: string;
    label?: React.ReactNode;
}) {
    const live = match.status.value === 'in_play';
    const body = (
        <>
            {showMeta && (
                <div className="bg-muted/40 text-muted-foreground flex items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]">
                    <span className="truncate font-semibold tracking-wide uppercase">
                        {label ?? match.round_label ?? match.group ?? `Ronda ${match.round}`}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                        {live ? (
                            <>
                                {(match.court ?? match.court_label) && (
                                    <span className="flex items-center gap-1 font-semibold">
                                        <MapPin className="size-3" />
                                        {match.court ?? match.court_label}
                                    </span>
                                )}
                                <LiveBadge />
                            </>
                        ) : (
                            <>
                                {match.time && (
                                    <span className="flex items-center gap-1">
                                        <Clock className="size-3" />
                                        {match.day ? `${match.day} ` : ''}
                                        {match.time}
                                    </span>
                                )}
                                {(match.court ?? match.court_label) && (
                                    <span className="flex items-center gap-1">
                                        <MapPin className="size-3" />
                                        {match.court ?? match.court_label}
                                    </span>
                                )}
                                {match.status.value === 'bye' && <span className="font-semibold">Pasa directo</span>}
                                {match.is_draw && <span className="font-semibold text-sky-600">Empate</span>}
                                {match.status.value === 'walkover' && <span className="font-semibold text-amber-600">W.O.</span>}
                                {match.status.value === 'retired' && <span className="font-semibold text-amber-600">Retiro</span>}
                            </>
                        )}
                    </span>
                </div>
            )}
            <div className="divide-y">
                <TeamRow match={match} side={1} compact={compact} />
                <TeamRow match={match} side={2} compact={compact} />
            </div>
        </>
    );
    const cls = cn(
        'bg-card block overflow-hidden rounded-xl border text-left shadow-xs transition',
        (href || onClick) && 'hover:border-primary/40 hover:shadow-md',
        live && 'border-rose-400/60 ring-1 ring-rose-400/30',
        className,
    );

    if (href)
        return (
            <Link href={href} className={cls} preserveScroll>
                {body}
            </Link>
        );
    if (onClick)
        return (
            <button type="button" onClick={onClick} className={cn(cls, 'w-full')}>
                {body}
            </button>
        );
    return <div className={cls}>{body}</div>;
}
