import { EmptyState } from '@/components/padel/empty-state';
import { PlayerAvatar, playerHref } from '@/components/padel/player-avatar';
import ClubLayout from '@/layouts/club-layout';
import { dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { ArrowLeft, Crown, Medal, Percent, Swords, Target, Trophy } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type Person = { id: number; name: string };

interface Props {
    player: {
        id: number;
        name: string;
        photo: string | null;
        category: string | null;
        side: string | null;
        is_member: boolean;
        since: string | null;
    };
    ranking: { position: number | null; points: number; category_position: number | null; validity_months: number };
    stats: {
        tournaments: number;
        titles: number;
        played: number;
        won: number;
        lost: number;
        win_rate: number | null;
        games_for: number;
        games_against: number;
        effectiveness: number | null;
    };
    titles: { tournament: string | null; slug: string | null; level: string | null; date: string | null }[];
    evolution: { date: string; gained: number; total: number; reason: string }[];
    recent: {
        id: number;
        tournament: string | null;
        tournament_slug: string | null;
        category: string | null;
        round: string;
        date: string | null;
        partners: Person[];
        rivals: Person[];
        score: string;
        games_for: number;
        games_against: number;
        result: 'won' | 'lost' | 'draw';
    }[];
}

export default function PlayerProfile({ player, ranking, stats, titles, evolution, recent }: Props) {
    const { club } = usePage<SharedData>().props;

    const hero = (
        <section className="bg-court-pattern text-white">
            <div className="mx-auto max-w-4xl px-4 pt-6 pb-8 sm:pt-8">
                <Link href={route('club.ranking')} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/70 hover:text-white">
                    <ArrowLeft className="size-4" /> Ranking
                </Link>
                <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center">
                    <PlayerAvatar
                        name={player.name}
                        photo={player.photo}
                        className="size-24 bg-white/10 text-2xl text-white ring-4 ring-white/15 sm:size-28"
                    />
                    <div className="min-w-0 flex-1">
                        <div className="text-ball text-xs font-bold tracking-[0.2em] uppercase">{club?.name}</div>
                        <h1 className="font-display mt-1 text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">{player.name}</h1>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/75">
                            {player.category && (
                                <span className="bg-ball font-display text-ball-foreground rounded-full px-2.5 py-0.5 text-xs font-bold">
                                    {player.category}
                                </span>
                            )}
                            {player.side && (
                                <span>{player.side === 'Ambos' ? 'Juega de drive y revés' : `Juega de ${player.side.toLowerCase()}`}</span>
                            )}
                            {player.since && <span>En el club desde {player.since}</span>}
                        </div>
                    </div>
                    <div className="flex gap-3">
                        <HeroNumber label="Ranking" value={ranking.position ? `${ranking.position}º` : '—'} hint={`${ranking.points} pts`} />
                        <HeroNumber label="Títulos" value={String(stats.titles)} icon={<Crown className="size-4 text-amber-300" />} />
                    </div>
                </div>
            </div>
        </section>
    );

    return (
        <ClubLayout title={player.name} hero={hero}>
            <div className="mx-auto max-w-4xl space-y-8">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Stat icon={Trophy} label="Torneos jugados" value={String(stats.tournaments)} />
                    <Stat icon={Swords} label="Partidos" value={String(stats.played)} hint={`${stats.won} ganados · ${stats.lost} perdidos`} />
                    <Stat icon={Percent} label="Partidos ganados" value={stats.win_rate === null ? '—' : `${stats.win_rate} %`} />
                    <Stat
                        icon={Target}
                        label="Efectividad"
                        value={stats.effectiveness === null ? '—' : `${stats.effectiveness} %`}
                        hint={`${stats.games_for} juegos/puntos ganados de ${stats.games_for + stats.games_against}`}
                    />
                </div>

                <section className="bg-card rounded-2xl border p-5">
                    <div className="mb-3 flex items-end justify-between gap-2">
                        <h2 className="flex items-center gap-2 text-lg font-bold">
                            <Medal className="text-club size-5" /> Evolución en el ranking
                        </h2>
                        {ranking.category_position && player.category && (
                            <span className="text-muted-foreground text-xs">
                                {ranking.category_position}º en {player.category}
                            </span>
                        )}
                    </div>
                    {evolution.length === 0 ? (
                        <p className="text-muted-foreground py-6 text-center text-sm">Aún no suma puntos de ranking en el club.</p>
                    ) : (
                        <>
                            <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={evolution} margin={{ left: -8, right: 8, top: 8 }}>
                                        <defs>
                                            <linearGradient id="evo" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                                                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid vertical={false} stroke="var(--border)" />
                                        <XAxis
                                            dataKey="date"
                                            tickFormatter={(d) => dateLabel(String(d), { day: 'numeric', month: 'short' })}
                                            tickLine={false}
                                            axisLine={false}
                                            fontSize={11}
                                            stroke="var(--muted-foreground)"
                                        />
                                        <YAxis
                                            tickLine={false}
                                            axisLine={false}
                                            fontSize={11}
                                            width={44}
                                            stroke="var(--muted-foreground)"
                                            allowDecimals={false}
                                        />
                                        <Tooltip
                                            labelFormatter={(d) => dateLabel(String(d), { day: 'numeric', month: 'long', year: 'numeric' })}
                                            formatter={(v, _n, item) => [
                                                `${v} pts (+${(item.payload as Props['evolution'][number]).gained})`,
                                                (item.payload as Props['evolution'][number]).reason || 'Acumulado',
                                            ]}
                                            contentStyle={{
                                                borderRadius: 12,
                                                border: '1px solid var(--border)',
                                                background: 'var(--popover)',
                                                fontSize: 12,
                                            }}
                                        />
                                        <Area
                                            type="monotone"
                                            dataKey="total"
                                            stroke="var(--chart-1)"
                                            strokeWidth={2}
                                            fill="url(#evo)"
                                            dot={{ r: 4, strokeWidth: 2, fill: 'var(--card)' }}
                                            activeDot={{ r: 5 }}
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                            <p className="text-muted-foreground mt-2 text-xs">
                                Puntos acumulados en torneos del club. El ranking vigente cuenta los últimos {ranking.validity_months} meses.
                            </p>
                        </>
                    )}
                </section>

                {titles.length > 0 && (
                    <section>
                        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                            <Crown className="size-5 text-amber-500" /> Títulos
                        </h2>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {titles.map((t, i) => (
                                <div key={i} className="bg-card flex items-center gap-3 rounded-xl border px-4 py-3">
                                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950">
                                        <Trophy className="size-4" />
                                    </span>
                                    <div className="min-w-0 text-sm">
                                        {t.slug ? (
                                            <Link
                                                href={route('club.tournaments.show', { tournament: t.slug })}
                                                className="font-semibold hover:underline"
                                            >
                                                {t.tournament}
                                            </Link>
                                        ) : (
                                            <span className="font-semibold">{t.tournament}</span>
                                        )}
                                        <div className="text-muted-foreground text-xs">
                                            {[t.level, t.date && dateLabel(t.date, { month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                <section>
                    <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                        <Swords className="text-club size-5" /> Últimos partidos
                    </h2>
                    {recent.length === 0 ? (
                        <EmptyState icon={Swords} title="Aún no juega partidos de torneo en el club" />
                    ) : (
                        <ul className="bg-card divide-y overflow-hidden rounded-2xl border">
                            {recent.map((m) => (
                                <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                                    <span
                                        className={cn(
                                            'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold',
                                            m.result === 'won'
                                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                : m.result === 'lost'
                                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                                  : 'bg-muted text-muted-foreground',
                                        )}
                                        title={m.result === 'won' ? 'Ganado' : m.result === 'lost' ? 'Perdido' : 'Empate'}
                                    >
                                        {m.result === 'won' ? 'G' : m.result === 'lost' ? 'P' : 'E'}
                                    </span>
                                    <div className="min-w-0 flex-1 text-sm">
                                        <div className="truncate">
                                            {m.partners.length > 0 && (
                                                <>
                                                    Con <People people={m.partners} />{' '}
                                                </>
                                            )}
                                            vs. <People people={m.rivals} />
                                        </div>
                                        <div className="text-muted-foreground truncate text-xs">
                                            {[m.tournament, m.category, m.round, m.date && dateLabel(m.date, { day: 'numeric', month: 'short' })]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </div>
                                    </div>
                                    <span className="tabular font-display shrink-0 text-sm font-bold whitespace-pre">
                                        {m.score || `${m.games_for}-${m.games_against}`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </ClubLayout>
    );
}

function People({ people }: { people: Person[] }) {
    return (
        <>
            {people.map((p, i) => (
                <span key={p.id}>
                    {i > 0 && ' / '}
                    <Link href={playerHref(p.id)} className="font-semibold hover:underline">
                        {p.name}
                    </Link>
                </span>
            ))}
        </>
    );
}

function HeroNumber({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon?: React.ReactNode }) {
    return (
        <div className="min-w-24 rounded-2xl bg-white/[0.07] px-4 py-3 text-center ring-1 ring-white/15">
            <div className="flex items-center justify-center gap-1 text-[11px] font-bold tracking-wider text-white/60 uppercase">
                {icon} {label}
            </div>
            <div className="font-display text-ball mt-0.5 text-3xl font-extrabold">{value}</div>
            {hint && <div className="tabular text-xs text-white/60">{hint}</div>}
        </div>
    );
}

function Stat({
    icon: Icon,
    label,
    value,
    hint,
}: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string;
    hint?: string;
}) {
    return (
        <div className="bg-card rounded-2xl border p-4">
            <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold">
                <Icon className="text-club size-4" /> {label}
            </div>
            <div className="font-display mt-1 text-2xl font-extrabold">{value}</div>
            {hint && <div className="text-muted-foreground mt-0.5 text-xs">{hint}</div>}
        </div>
    );
}
