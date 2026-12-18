import { EmptyState } from '@/components/padel/empty-state';
import { playerHref } from '@/components/padel/player-avatar';
import ClubLayout from '@/layouts/club-layout';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { RankingRow, SharedData } from '@/types';
import { Link, router, usePage } from '@inertiajs/react';
import { Crown, Info, Medal, Search, Trophy } from 'lucide-react';
import { useState } from 'react';

interface Props {
    levels: string[];
    level: string | null;
    gender: string | null;
    genders: Record<string, string>;
    rows: RankingRow[];
    validity_months: number;
    /** Texto del club: premios de fin de año, auspiciadores… */
    description: string | null;
    me: number | null;
}

export default function Ranking({ levels, level, gender, genders, rows, validity_months, description, me }: Props) {
    const { club } = usePage<SharedData>().props;
    const [q, setQ] = useState('');
    const go = (params: { categoria?: string | null; genero?: string | null }) => {
        const data = { categoria: level, genero: gender, ...params };
        router.get(route('club.ranking'), Object.fromEntries(Object.entries(data).filter(([, v]) => v)) as Record<string, string>, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };
    const podium = rows.slice(0, 3);
    const filtered = q.trim() ? rows.filter((r) => r.name?.toLowerCase().includes(q.trim().toLowerCase())) : rows;
    const mine = me ? rows.find((r) => r.user_id === me) : undefined;

    const hero = (
        <section className="bg-court-pattern text-white">
            <div className="mx-auto max-w-4xl px-4 pt-10 pb-6 sm:pt-14">
                <div className="text-ball text-xs font-bold tracking-[0.2em] uppercase">{club?.name}</div>
                <h1 className="font-display mt-2 flex items-center gap-3 text-4xl font-extrabold tracking-tight sm:text-5xl">Ranking</h1>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-white/70">
                    <Info className="size-4" /> Puntos de los últimos {validity_months} meses
                </p>

                {/* Filtros */}
                {levels.length > 0 && (
                    <div className="scrollbar-none -mx-4 mt-6 flex gap-2 overflow-x-auto px-4">
                        {[null, ...levels].map((l) => (
                            <button
                                key={l ?? 'todas'}
                                onClick={() => go({ categoria: l ?? 'todas' })}
                                className={cn(
                                    'shrink-0 rounded-full px-4 py-2 text-sm font-bold transition',
                                    l === (level ?? null)
                                        ? 'bg-ball text-ball-foreground shadow-ball/20 shadow-lg'
                                        : 'bg-white/10 text-white/80 ring-1 ring-white/15 hover:bg-white/20',
                                )}
                            >
                                {l ?? 'Todas'}
                            </button>
                        ))}
                    </div>
                )}
                <div className="scrollbar-none -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
                    {[['', 'Todos'] as [string, string], ...Object.entries(genders)].map(([v, label]) => (
                        <button
                            key={v}
                            onClick={() => go({ genero: v || null })}
                            className={cn(
                                'shrink-0 rounded-lg px-3 py-1 text-xs font-semibold transition',
                                (gender ?? '') === v ? 'text-court bg-white' : 'text-white/70 hover:bg-white/10 hover:text-white',
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                {/* Podio */}
                {podium.length > 0 && (
                    <div className="mt-8 grid grid-cols-3 items-end gap-2 sm:gap-4">
                        {[podium[1], podium[0], podium[2]].map((r, i) =>
                            r ? <PodiumStep key={r.user_id} row={r} place={i === 1 ? 1 : i === 0 ? 2 : 3} me={r.user_id === me} /> : <div key={i} />,
                        )}
                    </div>
                )}
            </div>
        </section>
    );

    return (
        <ClubLayout title="Ranking" hero={hero}>
            <div className="mx-auto max-w-4xl">
                {description && (
                    <div className="bg-card mb-5 flex gap-3 rounded-2xl border p-4 shadow-xs">
                        <Trophy className="mt-0.5 size-5 shrink-0 text-amber-500" />
                        <p className="text-sm whitespace-pre-line">{description}</p>
                    </div>
                )}
                {rows.length === 0 ? (
                    <EmptyState
                        icon={Trophy}
                        title="Aún no hay puntos en esta categoría"
                        description="Los puntos se suman al terminar cada torneo que otorga ranking."
                    />
                ) : (
                    <>
                        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="relative sm:w-72">
                                <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                                <input
                                    value={q}
                                    onChange={(e) => setQ(e.target.value)}
                                    placeholder="Buscar jugador…"
                                    className="bg-card focus-visible:ring-ring h-10 w-full rounded-full border pr-4 pl-9 text-sm focus-visible:ring-2 focus-visible:outline-none"
                                />
                            </div>
                            {mine && (
                                <div className="bg-club/10 text-club flex items-center gap-2 rounded-full px-4 py-2 text-sm">
                                    Vas <strong className="tabular font-display text-base">{mine.position}º</strong> con{' '}
                                    <strong className="tabular">{mine.points}</strong> puntos
                                </div>
                            )}
                        </div>
                        <div className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                            <table className="tabular w-full text-sm">
                                <thead>
                                    <tr className="bg-muted/50 text-muted-foreground border-b text-[11px] tracking-wide uppercase">
                                        <th className="w-14 py-2.5 pl-4 text-left">#</th>
                                        <th className="py-2.5 text-left">Jugador</th>
                                        <th className="hidden w-24 py-2.5 text-center sm:table-cell">Torneos</th>
                                        <th className="w-24 py-2.5 pr-4 text-right">Puntos</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.map((r) => {
                                        const isMe = r.user_id === me;
                                        return (
                                            <tr key={r.user_id} className={cn('border-b last:border-0', isMe && 'bg-club/10')}>
                                                <td className="py-3 pl-4">
                                                    <span
                                                        className={cn(
                                                            'flex size-7 items-center justify-center rounded-full text-xs font-bold',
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
                                                <td className="max-w-0 py-3">
                                                    <div className="flex items-center gap-2.5">
                                                        <span
                                                            className={cn(
                                                                'hidden size-8 shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-bold sm:flex',
                                                                isMe ? 'bg-club text-white' : 'bg-muted text-muted-foreground',
                                                            )}
                                                        >
                                                            {r.photo ? (
                                                                <img src={r.photo} alt="" className="size-full object-cover" />
                                                            ) : (
                                                                initials(r.name ?? '')
                                                            )}
                                                        </span>
                                                        <Link href={playerHref(r.user_id)} className="truncate font-semibold hover:underline">
                                                            {r.name}
                                                        </Link>
                                                        {isMe && (
                                                            <span className="bg-club shrink-0 rounded-full px-1.5 py-px text-[10px] font-bold text-white uppercase">
                                                                Tú
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-muted-foreground text-xs sm:hidden">
                                                        {r.tournaments} {r.tournaments === 1 ? 'torneo' : 'torneos'}
                                                    </div>
                                                </td>
                                                <td className="text-muted-foreground hidden py-3 text-center sm:table-cell">{r.tournaments}</td>
                                                <td className="font-display py-3 pr-4 text-right text-base font-extrabold">{r.points}</td>
                                            </tr>
                                        );
                                    })}
                                    {filtered.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="text-muted-foreground py-8 text-center">
                                                Nadie coincide con «{q}».
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </ClubLayout>
    );
}

function PodiumStep({ row, place, me }: { row: RankingRow; place: 1 | 2 | 3; me: boolean }) {
    const style = {
        1: { h: 'h-28 sm:h-36', ring: 'ring-amber-400', badge: 'bg-amber-400 text-amber-950', block: 'from-amber-400/35 to-amber-400/5' },
        2: { h: 'h-20 sm:h-24', ring: 'ring-slate-300', badge: 'bg-slate-300 text-slate-800', block: 'from-slate-300/30 to-slate-300/5' },
        3: { h: 'h-14 sm:h-16', ring: 'ring-orange-300', badge: 'bg-orange-300 text-orange-900', block: 'from-orange-300/30 to-orange-300/5' },
    }[place];
    return (
        <Link href={playerHref(row.user_id)} className="flex min-w-0 flex-col items-center text-center">
            {place === 1 ? (
                <Crown className="mb-1 size-6 text-amber-400" />
            ) : (
                <Medal className={cn('mb-1 size-5', place === 2 ? 'text-slate-300' : 'text-orange-300')} />
            )}
            <div
                className={cn(
                    'font-display flex items-center justify-center overflow-hidden rounded-full bg-white/10 font-extrabold ring-4',
                    style.ring,
                    place === 1 ? 'size-16 text-xl sm:size-20 sm:text-2xl' : 'size-12 text-base sm:size-16 sm:text-lg',
                    me && 'bg-club',
                )}
            >
                {row.photo ? <img src={row.photo} alt="" className="size-full object-cover" /> : initials(row.name ?? '')}
            </div>
            <div className="mt-2 line-clamp-2 w-full px-1 text-xs leading-tight font-bold sm:text-sm">{row.name}</div>
            <div className="tabular text-xs text-white/70">
                <strong className="font-display text-ball text-base sm:text-lg">{row.points}</strong> pts
            </div>
            <div className={cn('mt-2 flex w-full items-start justify-center rounded-t-xl bg-gradient-to-b pt-2', style.h, style.block)}>
                <span className={cn('flex size-7 items-center justify-center rounded-full text-sm font-extrabold', style.badge)}>{place}</span>
            </div>
        </Link>
    );
}
