import { matchHref, useAutoRefresh } from '@/components/club/live';
import { EnumBadge, LiveBadge } from '@/components/padel/enum-badge';
import { PlayerAvatar, playerHref } from '@/components/padel/player-avatar';
import ClubLayout from '@/layouts/club-layout';
import { dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Category, Match, Tournament } from '@/types';
import { Link } from '@inertiajs/react';
import { ArrowLeft, ArrowRight, CalendarDays, Flag, History, MapPin, Play, Swords, Timer, Trophy } from 'lucide-react';

type Player = { id: number; name: string; category: string | null; photo?: string | null };

interface Props {
    tournament: Tournament;
    category: Category;
    match: Match & {
        players1: Player[];
        players2: Player[];
        started_at: string | null;
        finished_at: string | null;
        duration: number | null;
        next: { id: number; label: string } | null;
        games: { t1: number | null; t2: number | null };
    };
    head_to_head: number;
}

export default function MatchShow({ tournament, category, match, head_to_head }: Props) {
    const live = match.status.value === 'in_play';
    // También se refresca un partido por jugarse con ambos equipos definidos, para verlo empezar.
    useAutoRefresh(['match'], 15000, live || (!match.done && match.ready));
    const points = category.is_points || match.stage === 'americano';
    const sets = match.score.filter((s) => s[0] !== null || s[1] !== null);
    const setsWon = (side: 1 | 2) =>
        sets.filter((s, i) => (live && i === sets.length - 1 ? false : (s[side - 1] ?? 0) > (s[side === 1 ? 1 : 0] ?? 0))).length;
    const back = route('club.tournaments.show', { tournament: tournament.slug, categoria: category.id });
    const stageLabel = match.round_label ?? (match.group ? match.group : `Ronda ${match.round}`);

    const hero = (
        <section className="bg-court-pattern relative overflow-hidden text-white">
            <div className="relative mx-auto max-w-4xl px-4 pt-6 pb-10">
                <Link href={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/70 hover:text-white">
                    <ArrowLeft className="size-4" /> {tournament.name}
                </Link>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-center">
                    {live ? <LiveBadge /> : <EnumBadge value={match.status} className="bg-white/90" />}
                    <span className="text-sm font-bold tracking-wide text-white/80 uppercase">
                        {category.full_name} · {stageLabel}
                    </span>
                </div>

                {/* Marcador */}
                <div
                    className={cn(
                        'mt-6 overflow-hidden rounded-3xl bg-white/[0.07] ring-1 backdrop-blur',
                        live ? 'ring-2 ring-rose-500/60' : 'ring-white/15',
                    )}
                >
                    {sets.length > 0 && (
                        <div className="flex justify-end gap-1.5 border-b border-white/10 px-4 py-2 text-[10px] font-bold tracking-widest text-white/50 uppercase sm:gap-2 sm:px-6">
                            {sets.map((_, i) => (
                                <span key={i} className="w-10 text-center sm:w-14">
                                    {points ? 'Puntos' : `Set ${i + 1}`}
                                </span>
                            ))}
                        </div>
                    )}
                    {([1, 2] as const).map((side) => {
                        const players = side === 1 ? match.players1 : match.players2;
                        const team = side === 1 ? match.team1 : match.team2;
                        const won = match.winner === side;
                        const lost = match.winner !== null && !won;
                        return (
                            <div
                                key={side}
                                className={cn(
                                    'flex items-center gap-3 px-4 py-4 sm:px-6 sm:py-5',
                                    side === 1 && 'border-b border-white/10',
                                    won && 'bg-ball/[0.12]',
                                )}
                            >
                                <div className={cn('min-w-0 flex-1', lost && 'opacity-55')}>
                                    {players.length > 0 ? (
                                        players.map((p) => (
                                            <div key={p.id} className="flex items-center gap-2">
                                                <PlayerAvatar
                                                    name={p.name}
                                                    photo={p.photo}
                                                    className="hidden size-7 bg-white/10 text-[10px] text-white sm:flex"
                                                />
                                                <Link
                                                    href={playerHref(p.id)}
                                                    className="font-display truncate text-lg leading-snug font-extrabold hover:underline sm:text-2xl"
                                                >
                                                    {p.name}
                                                </Link>
                                                {p.category && (
                                                    <span className="hidden shrink-0 rounded bg-white/10 px-1.5 py-px text-[10px] font-bold text-white/70 sm:inline">
                                                        {p.category}
                                                    </span>
                                                )}
                                            </div>
                                        ))
                                    ) : (
                                        <span className="font-display text-lg text-white/50 italic sm:text-2xl">{team.name || 'Por definir'}</span>
                                    )}
                                    {won && (
                                        <span className="bg-ball text-ball-foreground mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase">
                                            <Trophy className="size-3" /> Ganador
                                        </span>
                                    )}
                                </div>
                                <div className="flex shrink-0 gap-1.5 sm:gap-2">
                                    {sets.map((s, i) => {
                                        const mine = s[side - 1];
                                        const other = s[side === 1 ? 1 : 0];
                                        const current = live && i === sets.length - 1;
                                        const setWon = !current && mine !== null && other !== null && mine > other;
                                        return (
                                            <span
                                                key={i}
                                                className={cn(
                                                    'tabular font-display flex h-12 w-10 items-center justify-center rounded-xl text-2xl font-extrabold sm:h-16 sm:w-14 sm:text-4xl',
                                                    current
                                                        ? 'bg-ball text-ball-foreground'
                                                        : setWon
                                                          ? 'text-court bg-white'
                                                          : 'bg-white/10 text-white/55',
                                                )}
                                            >
                                                {mine ?? 0}
                                            </span>
                                        );
                                    })}
                                    {sets.length === 0 && (
                                        <span className="flex h-12 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 sm:h-16 sm:w-14">
                                            –
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
                {match.status.value === 'walkover' && (
                    <p className="mt-3 text-center text-sm font-semibold text-amber-300">Partido ganado por W.O.</p>
                )}
                {match.status.value === 'bye' && (
                    <p className="mt-3 text-center text-sm font-semibold text-white/80">
                        Pasa directo a la ronda siguiente: no tiene rival en esta ronda.
                    </p>
                )}
                {match.is_draw && <p className="mt-3 text-center text-sm font-semibold text-sky-300">Empate: el partido terminó igualado.</p>}
                {match.status.value === 'retired' && (
                    <p className="mt-3 text-center text-sm font-semibold text-amber-300">Partido terminado por retiro</p>
                )}
                {!points && sets.length > 1 && match.winner && (
                    <p className="mt-3 text-center text-sm text-white/70">
                        Sets {setsWon(1)}–{setsWon(2)}
                        {match.games.t1 !== null && match.games.t2 !== null && ` · Games ${match.games.t1}–${match.games.t2}`}
                    </p>
                )}
            </div>
        </section>
    );

    return (
        <ClubLayout title={`${match.team1.name || 'Por definir'} vs ${match.team2.name || 'Por definir'}`} hero={hero}>
            <div className="mx-auto max-w-4xl space-y-8">
                {/* Datos del partido */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <Meta icon={Swords} label="Instancia" value={stageLabel} />
                    <Meta icon={MapPin} label="Cancha" value={match.court ?? match.court_label ?? 'Por definir'} />
                    <Meta
                        icon={CalendarDays}
                        label="Programado"
                        value={
                            match.scheduled_at
                                ? `${dateLabel(match.scheduled_at, { weekday: 'short', day: 'numeric', month: 'short' })} · ${match.time}`
                                : 'Por definir'
                        }
                    />
                    <Meta icon={Play} label="Comenzó" value={match.started_at ?? '—'} />
                    <Meta icon={Flag} label="Terminó" value={match.finished_at ?? (live ? 'En juego' : '—')} />
                    <Meta icon={Timer} label="Duración" value={match.duration ? formatDuration(match.duration) : '—'} />
                </div>

                {/* Cómo fue */}
                {sets.length > 0 && (
                    <section>
                        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                            <History className="text-club size-5" /> Cómo fue
                        </h2>
                        <ol className="border-club/25 relative space-y-3 border-l-2 pl-6">
                            {sets.map((s, i) => {
                                const a = s[0] ?? 0;
                                const b = s[1] ?? 0;
                                const current = live && i === sets.length - 1;
                                const winner = a === b ? null : a > b ? match.team1 : match.team2;
                                const total = Math.max(a + b, 1);
                                return (
                                    <li key={i} className="relative">
                                        <span
                                            className={cn(
                                                'ring-background absolute top-3 -left-[31px] size-3.5 rounded-full ring-4',
                                                current ? 'bg-rose-500' : 'bg-club',
                                            )}
                                        />
                                        <div className="bg-card rounded-2xl border p-4 shadow-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-muted-foreground text-xs font-bold tracking-wider uppercase">
                                                    {points ? 'Marcador' : `Set ${i + 1}`}
                                                </span>
                                                {current ? (
                                                    <LiveBadge label="En juego" />
                                                ) : (
                                                    <span className="tabular font-display text-lg font-extrabold">
                                                        {a}–{b}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="bg-muted mt-2 flex h-2.5 overflow-hidden rounded-full">
                                                <div className="bg-court dark:bg-primary h-full" style={{ width: `${(a / total) * 100}%` }} />
                                                <div className="bg-ball h-full" style={{ width: `${(b / total) * 100}%` }} />
                                            </div>
                                            <div className="text-muted-foreground mt-1.5 flex justify-between text-[11px]">
                                                <span className="truncate">{match.team1.name}</span>
                                                <span className="truncate">{match.team2.name}</span>
                                            </div>
                                            {!current && winner && <p className="mt-2 text-sm">{setStory(winner.name, a, b, points)}</p>}
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>
                    </section>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                    {match.next && (
                        <Link
                            href={matchHref(tournament.slug, match.next.id)}
                            className="group bg-card hover:border-club/40 flex items-center gap-3 rounded-2xl border p-4 shadow-xs transition hover:shadow-md"
                        >
                            <div className="bg-club/10 text-club flex size-10 shrink-0 items-center justify-center rounded-xl">
                                <Trophy className="size-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="text-muted-foreground text-xs">{match.winner ? 'El ganador ya avanzó a' : 'Quien gane avanza a'}</div>
                                <div className="font-bold">{match.next.label}</div>
                            </div>
                            <ArrowRight className="text-muted-foreground size-5 transition group-hover:translate-x-0.5" />
                        </Link>
                    )}
                    {match.team1.registration_id && match.team2.registration_id && (
                        <div className="bg-card flex items-center gap-3 rounded-2xl border p-4 shadow-xs">
                            <div className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-xl">
                                <Swords className="size-5" />
                            </div>
                            <div className="text-sm">
                                <div className="text-muted-foreground text-xs">Historial entre ambas parejas</div>
                                <div className="font-bold">
                                    {head_to_head === 0
                                        ? 'Primer enfrentamiento'
                                        : `${head_to_head} ${head_to_head === 1 ? 'partido previo' : 'partidos previos'}`}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <Link href={back} className="text-club inline-flex items-center gap-1.5 text-sm font-semibold hover:underline">
                    <ArrowLeft className="size-4" /> Volver a {category.name}
                </Link>
            </div>
        </ClubLayout>
    );
}

function Meta({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
    return (
        <div className="bg-card rounded-2xl border p-3.5 shadow-xs">
            <div className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase">
                <Icon className="size-3.5" /> {label}
            </div>
            <div className="mt-1 truncate font-semibold">{value}</div>
        </div>
    );
}

function setStory(name: string, a: number, b: number, points: boolean) {
    const diff = Math.abs(a - b);
    const hi = Math.max(a, b);
    if (points)
        return (
            <>
                <strong>{name}</strong> ganó por {diff} {diff === 1 ? 'punto' : 'puntos'} de diferencia.
            </>
        );
    if (hi >= 10)
        return (
            <>
                <strong>{name}</strong> se quedó con el súper tie-break.
            </>
        );
    if (hi === 7 && diff === 1)
        return (
            <>
                <strong>{name}</strong> lo ganó en el tie-break.
            </>
        );
    if (diff >= 5)
        return (
            <>
                <strong>{name}</strong> dominó el set sin dar opciones.
            </>
        );
    return (
        <>
            <strong>{name}</strong> se lo llevó por {diff} {diff === 1 ? 'game' : 'games'} de diferencia.
        </>
    );
}

function formatDuration(min: number) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}
