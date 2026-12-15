import { cn } from '@/lib/utils';
import type { StandingRow } from '@/types';

/** Tabla de posiciones de un grupo (parejas). Marca a los clasificados. */
export function StandingsTable({
    rows,
    qualifiers = 0,
    title,
    className,
}: {
    rows: StandingRow[];
    qualifiers?: number;
    title?: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('bg-card overflow-hidden rounded-xl border', className)}>
            {title && <div className="bg-court font-display border-b px-3 py-2 text-sm font-bold text-white">{title}</div>}
            <table className="tabular w-full text-sm">
                <thead>
                    <tr className="text-muted-foreground border-b text-[11px] tracking-wide uppercase">
                        <th className="w-8 py-2 pl-3 text-left">#</th>
                        <th className="py-2 text-left">Pareja</th>
                        <th className="w-8 py-2 text-center" title="Partidos jugados">
                            PJ
                        </th>
                        <th className="w-8 py-2 text-center" title="Ganados">
                            G
                        </th>
                        <th className="hidden w-14 py-2 text-center sm:table-cell" title="Sets a favor - en contra">
                            Sets
                        </th>
                        <th className="hidden w-16 py-2 text-center sm:table-cell" title="Games a favor - en contra">
                            Games
                        </th>
                        <th className="w-10 py-2 pr-3 text-right">Pts</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => {
                        const q = r.qualified ?? i < qualifiers;
                        return (
                            <tr key={r.registration_id ?? r.user_id ?? i} className={cn('border-b last:border-0', q && 'bg-ball/10')}>
                                <td className="py-2 pl-3">
                                    <span
                                        className={cn(
                                            'flex size-5 items-center justify-center rounded-full text-[11px] font-bold',
                                            q ? 'bg-ball text-ball-foreground' : 'text-muted-foreground',
                                        )}
                                    >
                                        {r.position ?? i + 1}
                                    </span>
                                </td>
                                <td className="max-w-0 truncate py-2 font-medium" title={(r.full_name as string) ?? r.name}>
                                    {r.name}
                                </td>
                                <td className="text-muted-foreground py-2 text-center">{r.played}</td>
                                <td className="py-2 text-center">{r.won}</td>
                                <td className="text-muted-foreground hidden py-2 text-center sm:table-cell">
                                    {r.sets_for}-{r.sets_against}
                                </td>
                                <td className="text-muted-foreground hidden py-2 text-center sm:table-cell">
                                    {r.games_for}-{r.games_against}
                                </td>
                                <td className="py-2 pr-3 text-right font-bold">{r.points}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

/** Tabla individual de americano / mexicano. */
export function IndividualTable({
    rows,
    className,
    highlight,
}: {
    rows: {
        user_id: number;
        name: string;
        short?: string;
        played: number;
        won: number;
        points_for: number;
        points_against: number;
        diff: number;
        position: number;
    }[];
    className?: string;
    highlight?: number | null;
}) {
    return (
        <div className={cn('bg-card overflow-hidden rounded-xl border', className)}>
            <table className="tabular w-full text-sm">
                <thead>
                    <tr className="text-muted-foreground border-b text-[11px] tracking-wide uppercase">
                        <th className="w-10 py-2 pl-3 text-left">#</th>
                        <th className="py-2 text-left">Jugador</th>
                        <th className="w-10 py-2 text-center">PJ</th>
                        <th className="w-10 py-2 text-center">G</th>
                        <th className="w-12 py-2 text-center">Dif</th>
                        <th className="w-14 py-2 pr-3 text-right">Puntos</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.user_id} className={cn('border-b last:border-0', r.user_id === highlight && 'bg-primary/10')}>
                            <td className="py-2 pl-3">
                                <span
                                    className={cn(
                                        'flex size-6 items-center justify-center rounded-full text-xs font-bold',
                                        r.position === 1
                                            ? 'bg-amber-400 text-amber-950'
                                            : r.position === 2
                                              ? 'bg-slate-300 text-slate-800'
                                              : r.position === 3
                                                ? 'bg-orange-300 text-orange-900'
                                                : 'text-muted-foreground',
                                    )}
                                >
                                    {r.position}
                                </span>
                            </td>
                            <td className="max-w-0 truncate py-2 font-medium">{r.name}</td>
                            <td className="text-muted-foreground py-2 text-center">{r.played}</td>
                            <td className="py-2 text-center">{r.won}</td>
                            <td
                                className={cn(
                                    'py-2 text-center',
                                    r.diff > 0 ? 'text-emerald-600' : r.diff < 0 ? 'text-rose-600' : 'text-muted-foreground',
                                )}
                            >
                                {r.diff > 0 ? `+${r.diff}` : r.diff}
                            </td>
                            <td className="py-2 pr-3 text-right font-bold">{r.points_for}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
