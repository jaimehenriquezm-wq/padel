import { dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Clock, MapPin } from 'lucide-react';

export type InterclubMatch = {
    id: number;
    category_id: number | null;
    registration_id: number | null;
    our_name: string;
    our_names: string | null;
    rival_names: string;
    scheduled_at: string | null;
    court: string | null;
    score: string | null;
    winner: 'us' | 'them' | null;
};

export type Scoreboard = {
    us: number;
    them: number;
    pending: number;
    total: number;
    to_win: number;
    need: number;
    decided: 'us' | 'them' | null;
};

/** Marcador por club del interclub: «Padelíssimo 5 – 2 Del Sol» y cuánto falta para ganar. */
export function InterclubScoreboard({
    board,
    club,
    rival,
    className,
    dark = false,
    what = 'el interclub',
}: {
    /** Lo que se gana: «el interclub» o «la categoría». */
    what?: string;
    board: Scoreboard;
    club: string;
    rival: string | null;
    className?: string;
    dark?: boolean;
}) {
    const rivalName = rival || 'Rival';
    const note =
        board.total === 0
            ? 'Aún no hay partidos cargados.'
            : board.decided === 'us'
              ? `¡${club} gana ${what}!`
              : board.decided === 'them'
                ? `${rivalName} gana ${what}.`
                : `${club} necesita ${board.need} ${board.need === 1 ? 'triunfo' : 'triunfos'} más para ganar (de ${board.total} partidos, gana quien llegue a ${board.to_win}).`;
    return (
        <div className={cn('rounded-2xl border p-4 sm:p-5', dark ? 'border-white/15 bg-white/10 text-white' : 'bg-card shadow-xs', className)}>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="min-w-0 text-right">
                    <div className="truncate text-sm font-bold sm:text-base">{club}</div>
                </div>
                <div className="font-display tabular flex items-center gap-2 text-4xl font-extrabold sm:text-5xl">
                    <span className={cn(board.us > board.them && 'text-emerald-500')}>{board.us}</span>
                    <span className="opacity-40">–</span>
                    <span className={cn(board.them > board.us && 'text-rose-500')}>{board.them}</span>
                </div>
                <div className="min-w-0">
                    <div className="truncate text-sm font-bold sm:text-base">{rivalName}</div>
                </div>
            </div>
            <p className={cn('mt-2 text-center text-xs sm:text-sm', dark ? 'text-white/70' : 'text-muted-foreground')}>
                {note}
                {board.pending > 0 && board.total > 0 && ` Quedan ${board.pending} por jugar.`}
            </p>
        </div>
    );
}

/** Fila de un partido del interclub (lectura). */
export function InterclubMatchRow({ m, rival, children }: { m: InterclubMatch; rival: string | null; children?: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-2 border-b py-3 last:border-0 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className={cn('font-semibold', m.winner === 'us' && 'text-emerald-600 dark:text-emerald-400')}>{m.our_name}</span>
                    <span className="text-muted-foreground text-xs">vs</span>
                    <span className={cn('font-semibold', m.winner === 'them' && 'text-rose-600 dark:text-rose-400')}>
                        {m.rival_names}
                        {rival && <span className="text-muted-foreground font-normal"> ({rival})</span>}
                    </span>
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
                                <MapPin className="size-3" /> {m.court}
                            </span>
                        )}
                    </div>
                )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
                {m.winner ? (
                    <span
                        className={cn(
                            'tabular rounded-full px-2.5 py-1 text-xs font-bold',
                            m.winner === 'us'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
                        )}
                    >
                        {m.score ? m.score : m.winner === 'us' ? 'Ganado' : 'Perdido'}
                    </span>
                ) : (
                    <span className="text-muted-foreground text-xs">Por jugar</span>
                )}
                {children}
            </div>
        </div>
    );
}
