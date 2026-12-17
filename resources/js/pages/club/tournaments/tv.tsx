import { useAutoRefresh, useNow } from '@/components/club/live';
import { Bracket } from '@/components/padel/bracket';
import { ClubLogo, PadeleaMark } from '@/components/padel/club-logo';
import { LiveBadge } from '@/components/padel/enum-badge';
import {
    currentRoundTimer,
    formatClock,
    SoundToggle,
    TimeUpOverlay,
    useRemaining,
    useServerOffset,
    useTimeUpAlarm,
} from '@/components/padel/round-clock';
import { IndividualTable, StandingsTable } from '@/components/padel/standings-table';
import ClubLayout from '@/layouts/club-layout';
import { cn } from '@/lib/utils';
import type { Match, SharedData, Tournament } from '@/types';
import { usePage } from '@inertiajs/react';
import { CalendarClock, Clock, MapPin, Timer, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CategoryData, ScheduleMatch } from './show';

interface Props {
    tournament: Tournament;
    categories: CategoryData[];
    schedule: ScheduleMatch[];
    live_count: number;
    progress: { played: number; total: number };
    server_now?: string;
}

type Slide = { key: string; title: string; subtitle: string; width?: number; render: () => React.ReactNode };

const ROTATE_MS = 15000;

export default function TournamentTv({ tournament, categories, schedule, live_count, progress, server_now }: Props) {
    const { club } = usePage<SharedData>().props;
    useAutoRefresh(['categories', 'schedule', 'live_count', 'progress', 'server_now'], 15000, true);
    const offset = useServerOffset(server_now);
    // Americanos con una ronda en juego: se muestran por cancha, con cronómetro si se juegan por tiempo.
    const roundBoards = categories
        .filter((c) => c.is_points)
        .map((c) => ({ category: c, matches: [...c.rounds.flatMap((r) => r.matches), ...c.groups.flatMap((g) => g.matches)] }))
        .filter((b) => b.matches.some((m) => m.status.value === 'in_play'))
        .slice(0, 2);
    const now = useNow(1000);
    const zoom = useTvZoom();
    const panelWidth = typeof window === 'undefined' ? 700 : (window.innerWidth * 5) / 12 - window.innerWidth * 0.05;

    const live = schedule.filter((m) => m.status.value === 'in_play');
    const upcoming = schedule.filter((m) => !m.done && m.status.value !== 'in_play').slice(0, live.length > 2 ? 4 : 6);
    // Resultados de todo el torneo (también los americanos por rondas, que no tienen horario programado).
    const everyMatch = new Map<number, Match>();
    [
        ...schedule,
        ...categories.flatMap((c) => [...c.rounds.flatMap((r) => r.matches), ...c.groups.flatMap((g) => g.matches), ...c.knockout]),
    ].forEach((m) => everyMatch.set(m.id, m));
    const results = [...everyMatch.values()]
        .filter((m) => m.done && m.status.value !== 'bye')
        .sort((a, b) => (b.finished_at ?? b.scheduled_at ?? '').localeCompare(a.finished_at ?? a.scheduled_at ?? ''))
        .slice(0, 6);
    const today = new Date().toDateString();

    const slides = useMemo<Slide[]>(() => {
        const out: Slide[] = [];
        categories.forEach((c) => {
            if (c.knockout.length)
                out.push({
                    key: `k${c.id}`,
                    title: c.full_name,
                    subtitle: 'Cuadro final',
                    width: new Set(c.knockout.map((m) => m.round)).size * 256,
                    render: () => <Bracket matches={c.knockout} className="mx-0 px-0" />,
                });
            if (c.groups.length)
                out.push({
                    key: `g${c.id}`,
                    title: c.full_name,
                    subtitle: c.format.value === 'groups_knockout' ? 'Fase de grupos' : 'Tabla de posiciones',
                    render: () => (
                        <div className={cn('grid gap-4', c.groups.length > 1 && 'grid-cols-2')}>
                            {c.groups.map((g) => (
                                <StandingsTable
                                    key={g.id}
                                    rows={g.standings}
                                    qualifiers={c.format.value === 'groups_knockout' ? c.qualifiers_per_group : 0}
                                    pointsBased={c.is_points}
                                    title={g.name}
                                />
                            ))}
                        </div>
                    ),
                });
            if (c.individual.length)
                out.push({
                    key: `i${c.id}`,
                    title: c.full_name,
                    subtitle: 'Tabla individual',
                    render: () => <IndividualTable rows={c.individual.slice(0, 12)} />,
                });
        });
        return out;
    }, [categories]);

    const [slide, setSlide] = useState(0);
    useEffect(() => {
        if (slides.length < 2) return;
        const id = window.setInterval(() => setSlide((s) => (s + 1) % slides.length), ROTATE_MS);
        return () => window.clearInterval(id);
    }, [slides.length]);
    const current = slides[slide % Math.max(slides.length, 1)];
    const pct = progress.total ? Math.round((progress.played / progress.total) * 100) : 0;

    return (
        <ClubLayout title={`${tournament.name} · TV`} bare>
            <div className="dark bg-court-pattern flex h-screen min-h-[720px] flex-col overflow-hidden p-[1.6vw] text-white">
                {/* Encabezado */}
                <header className="flex items-center gap-[1.4vw]">
                    {club && <ClubLogo name={club.name} logo={club.logo} color={club.color} className="size-[4.6vw] rounded-2xl p-1.5" />}
                    <div className="min-w-0 flex-1">
                        <div className="text-ball text-[0.95vw] font-bold tracking-[0.25em] uppercase">{club?.name}</div>
                        <h1 className="font-display truncate text-[2.6vw] leading-tight font-extrabold">{tournament.name}</h1>
                    </div>
                    {categories.some((c) => c.is_points && c.match_format.mode === 'time') && (
                        <SoundToggle className="bg-white/10 px-4 py-2 text-[0.9vw] text-white hover:bg-white/20" />
                    )}
                    {live_count > 0 && <LiveBadge label={`${live_count} en juego`} className="px-4 py-2 text-[1vw] [&>span]:size-2.5" />}
                    <div className="w-[14vw]">
                        <div className="flex justify-between text-[0.8vw] font-semibold text-white/60">
                            <span>Avance</span>
                            <span className="tabular">
                                {progress.played}/{progress.total}
                            </span>
                        </div>
                        <div className="mt-1 h-[0.5vw] overflow-hidden rounded-full bg-white/10">
                            <div className="from-club to-ball h-full rounded-full bg-gradient-to-r" style={{ width: `${pct}%` }} />
                        </div>
                    </div>
                    <div className="tabular font-display rounded-2xl bg-white/10 px-[1.2vw] py-[0.5vw] text-[3vw] leading-none font-extrabold ring-1 ring-white/15">
                        {now.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}
                    </div>
                </header>

                <div className="mt-[1.4vw] grid min-h-0 flex-1 grid-cols-12 gap-[1.4vw]">
                    {/* Columna izquierda: en vivo + próximos + resultados */}
                    <div className="col-span-7 flex min-h-0 flex-col gap-[1.2vw]">
                        {roundBoards.map((b) => (
                            <RoundBoard key={b.category.id} category={b.category} matches={b.matches} offset={offset} />
                        ))}
                        {roundBoards.length > 0 && live.length === 0 ? null : live.length > 0 ? (
                            <div className={cn('grid gap-[1vw]', live.length > 1 && 'grid-cols-2')}>
                                {live.slice(0, 4).map((m) => (
                                    <LiveScoreboard key={m.id} match={m} big={live.length === 1} />
                                ))}
                            </div>
                        ) : (
                            <div className="flex items-center gap-[1vw] rounded-3xl bg-white/[0.05] p-[1.4vw] ring-1 ring-white/10">
                                <Trophy className="text-ball size-[2.4vw]" />
                                <div>
                                    <div className="font-display text-[1.7vw] font-bold">No hay partidos en cancha en este momento</div>
                                    <div className="text-[1vw] text-white/60">
                                        {upcoming[0] ? `El próximo comienza a las ${upcoming[0].time}` : 'Pronto más acción'}
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="grid min-h-0 flex-1 grid-cols-2 gap-[1.2vw]">
                            <Panel title="Próximos partidos" icon={<CalendarClock className="size-[1.3vw]" />}>
                                {upcoming.length === 0 && <Empty>No hay partidos programados.</Empty>}
                                {upcoming.map((m) => (
                                    <div key={m.id} className="flex items-center gap-[0.8vw] border-b border-white/10 py-[0.6vw] last:border-0">
                                        <div className="tabular font-display text-ball w-[4.6vw] shrink-0 text-[1.5vw] leading-none font-extrabold">
                                            {m.scheduled_at && new Date(m.scheduled_at).toDateString() !== today && (
                                                <div className="text-[0.75vw] font-semibold text-white/60 capitalize">{m.day}</div>
                                            )}
                                            {m.time}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-[1.05vw] font-semibold">
                                                {m.team1.name || 'Por definir'} <span className="text-white/40">vs</span>{' '}
                                                {m.team2.name || 'Por definir'}
                                            </div>
                                            <div className="truncate text-[0.8vw] text-white/55">
                                                {m.category} · {m.round_label}
                                                {(m.court ?? m.court_label) && ` · ${m.court ?? m.court_label}`}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </Panel>
                            <Panel title="Últimos resultados" icon={<Trophy className="size-[1.3vw]" />}>
                                {results.length === 0 && <Empty>Aún no hay resultados.</Empty>}
                                {results.map((m) => (
                                    <div key={m.id} className="border-b border-white/10 py-[0.5vw] last:border-0">
                                        <div className="truncate text-[0.75vw] font-semibold tracking-wide text-white/50 uppercase">
                                            {m.category} · {m.round_label}
                                        </div>
                                        <ResultLine match={m} side={1} />
                                        <ResultLine match={m} side={2} />
                                    </div>
                                ))}
                            </Panel>
                        </div>
                    </div>

                    {/* Columna derecha: cuadros y tablas rotando */}
                    <div className="col-span-5 flex min-h-0 flex-col overflow-hidden rounded-3xl bg-white/[0.04] ring-1 ring-white/10">
                        {current ? (
                            <>
                                <div className="flex items-end justify-between gap-2 border-b border-white/10 px-[1.4vw] py-[1vw]">
                                    <div className="min-w-0">
                                        <div className="text-ball text-[0.85vw] font-bold tracking-[0.2em] uppercase">{current.subtitle}</div>
                                        <div className="font-display truncate text-[1.9vw] font-extrabold">{current.title}</div>
                                    </div>
                                    {slides.length > 1 && (
                                        <div className="flex shrink-0 gap-1.5 pb-1">
                                            {slides.map((s, i) => (
                                                <span
                                                    key={s.key}
                                                    className={cn(
                                                        'h-[0.4vw] rounded-full transition-all',
                                                        i === slide % slides.length ? 'bg-ball w-[2vw]' : 'w-[0.4vw] bg-white/25',
                                                    )}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div
                                    key={current.key}
                                    className="animate-in fade-in slide-in-from-right-4 min-h-0 flex-1 overflow-hidden p-[1.2vw] duration-700"
                                >
                                    <div
                                        className="text-foreground"
                                        style={{ zoom: current.width ? Math.min(zoom, Math.max(0.6, panelWidth / current.width)) : zoom }}
                                    >
                                        {current.render()}
                                    </div>
                                </div>
                                {slides.length > 1 && (
                                    <div className="h-1 bg-white/5">
                                        <div
                                            key={`p${slide}`}
                                            className="bg-ball/70 h-full"
                                            style={{ animation: `tv-progress ${ROTATE_MS}ms linear` }}
                                        />
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="m-auto text-[1.2vw] text-white/50">Los cuadros aparecerán al realizarse el sorteo.</div>
                        )}
                    </div>
                </div>

                <footer className="mt-[1vw] flex items-center justify-between text-[0.8vw] text-white/45">
                    <span>Resultados en vivo en {typeof window !== 'undefined' ? window.location.host : ''}</span>
                    <PadeleaMark light className="text-[1vw] [&_svg]:size-[1.3vw]" />
                </footer>
                <style>{`@keyframes tv-progress { from { width: 0 } to { width: 100% } }`}</style>
            </div>
        </ClubLayout>
    );
}

/** Agranda los componentes compartidos (tablas, llaves) en pantallas grandes. */
function useTvZoom() {
    const calc = () => (typeof window === 'undefined' ? 1 : Math.min(1.7, Math.max(1, window.innerWidth / 1400)));
    const [zoom, setZoom] = useState(calc);
    useEffect(() => {
        const onResize = () => setZoom(calc());
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    return zoom;
}

function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl bg-white/[0.04] px-[1.2vw] py-[1vw] ring-1 ring-white/10">
            <h2 className="mb-[0.4vw] flex items-center gap-2 text-[1vw] font-bold tracking-[0.15em] text-white/70 uppercase">
                {icon}
                {title}
            </h2>
            <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
        </section>
    );
}

function Empty({ children }: { children: React.ReactNode }) {
    return <div className="py-[1vw] text-[1vw] text-white/45">{children}</div>;
}

function ResultLine({ match, side }: { match: Match; side: 1 | 2 }) {
    const team = side === 1 ? match.team1 : match.team2;
    const won = match.winner === side;
    return (
        <div className={cn('flex items-center gap-[0.6vw] text-[1vw]', won ? 'font-bold text-white' : 'text-white/55')}>
            <span className="min-w-0 flex-1 truncate">{team.name || '—'}</span>
            {won && <Trophy className="text-ball size-[0.9vw]" />}
            <span className="tabular flex gap-[0.4vw] font-mono">
                {match.status.value === 'walkover' ? (
                    <span>{won ? 'W.O.' : ''}</span>
                ) : (
                    match.score.map((s, i) => (
                        <span key={i} className="w-[1.2vw] text-center">
                            {s[side - 1] ?? '–'}
                        </span>
                    ))
                )}
            </span>
        </div>
    );
}

function LiveScoreboard({ match, big }: { match: ScheduleMatch; big?: boolean }) {
    const sets = match.score.length ? match.score : [[null, null] as [number | null, number | null]];
    return (
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-white/[0.10] to-white/[0.03] ring-2 ring-rose-500/50">
            <div className="flex items-center justify-between gap-2 bg-black/25 px-[1.2vw] py-[0.6vw]">
                <div className="flex min-w-0 items-center gap-[0.6vw]">
                    <LiveBadge className="text-[0.75vw]" />
                    <span className="truncate text-[0.9vw] font-semibold tracking-wide text-white/75 uppercase">
                        {match.category} · {match.round_label}
                    </span>
                </div>
                {(match.court ?? match.court_label) && (
                    <span className="bg-club flex shrink-0 items-center gap-1 rounded-full px-[0.7vw] py-[0.2vw] text-[0.9vw] font-bold">
                        <MapPin className="size-[0.9vw]" /> {match.court ?? match.court_label}
                    </span>
                )}
            </div>
            <div className="divide-y divide-white/10">
                {([1, 2] as const).map((side) => {
                    const team = side === 1 ? match.team1 : match.team2;
                    return (
                        <div key={side} className={cn('flex items-center gap-[1vw] px-[1.2vw]', big ? 'py-[1.4vw]' : 'py-[0.9vw]')}>
                            <div
                                className={cn('font-display min-w-0 flex-1 truncate font-extrabold', big ? 'text-[2.6vw]' : 'text-[1.55vw]')}
                                title={team.full}
                            >
                                {team.name}
                            </div>
                            <div className="flex gap-[0.5vw]">
                                {sets.map((s, i) => {
                                    const isLast = i === sets.length - 1;
                                    const mine = s[side - 1];
                                    const other = s[side === 1 ? 1 : 0];
                                    const setWon = !isLast && mine !== null && other !== null && mine > other;
                                    return (
                                        <span
                                            key={i}
                                            className={cn(
                                                'tabular font-display flex items-center justify-center rounded-xl font-extrabold',
                                                big ? 'h-[4.4vw] w-[4vw] text-[3vw]' : 'h-[2.9vw] w-[2.6vw] text-[1.9vw]',
                                                isLast
                                                    ? 'bg-ball text-ball-foreground shadow-ball/20 shadow-lg'
                                                    : setWon
                                                      ? 'text-court bg-white'
                                                      : 'bg-white/10 text-white/60',
                                            )}
                                        >
                                            {mine ?? 0}
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
            {match.time && (
                <div className="flex items-center gap-1 px-[1.2vw] pb-[0.6vw] text-[0.75vw] text-white/40">
                    <Clock className="size-[0.8vw]" /> Programado {match.time}
                </div>
            )}
        </div>
    );
}

/** Ronda de americano en juego: un recuadro por cancha y, si se juega por tiempo, la cuenta regresiva con aviso. */
function RoundBoard({ category, matches, offset }: { category: CategoryData; matches: Match[]; offset: number }) {
    const timed = category.match_format.mode === 'time';
    const minutes = Number(category.match_format.minutes ?? 20);
    const timer = timed ? currentRoundTimer(matches, minutes) : null;
    const remaining = useRemaining(timer?.endsAt ?? null, offset);
    const [alarm, closeAlarm] = useTimeUpAlarm(timer, remaining);
    const round = timer?.round ?? Math.max(...matches.filter((m) => m.status.value === 'in_play').map((m) => m.round));
    const list = matches.filter((m) => m.round === round).sort((a, b) => (a.court_number ?? a.position) - (b.court_number ?? b.position));
    const over = remaining !== null && remaining <= 0;
    const last = remaining !== null && remaining > 0 && remaining <= 60_000;

    return (
        <div className="rounded-3xl bg-white/[0.06] p-[1.2vw] ring-2 ring-white/10">
            <div className="flex items-center gap-[1vw]">
                <div className="min-w-0 flex-1">
                    <div className="text-ball text-[0.85vw] font-bold tracking-[0.2em] uppercase">{category.full_name}</div>
                    <div className="font-display text-[2vw] leading-tight font-extrabold">Ronda {round}</div>
                </div>
                {timer && remaining !== null && (
                    <div
                        className={cn(
                            'flex items-center gap-[0.6vw] rounded-2xl px-[1.2vw] py-[0.4vw] ring-1',
                            over ? 'animate-pulse bg-rose-600 ring-rose-400' : last ? 'bg-amber-500/20 ring-amber-400' : 'bg-black/30 ring-white/15',
                        )}
                    >
                        <Timer className="size-[2.4vw]" />
                        <span className="tabular font-mono text-[4.4vw] leading-none font-black">{over ? '¡Tiempo!' : formatClock(remaining)}</span>
                    </div>
                )}
            </div>
            <div className={cn('mt-[1vw] grid gap-[0.8vw]', list.length > 1 && 'grid-cols-2', list.length > 4 && 'grid-cols-3')}>
                {list.map((m) => (
                    <div key={m.id} className={cn('rounded-2xl bg-black/25 px-[1vw] py-[0.7vw]', m.done && 'opacity-60')}>
                        <div className="text-ball flex items-center gap-1 text-[1.1vw] font-extrabold uppercase">
                            <MapPin className="size-[1vw]" /> {m.court ?? m.court_label ?? `Partido ${m.position}`}
                        </div>
                        {([1, 2] as const).map((side) => {
                            const team = side === 1 ? m.team1 : m.team2;
                            const pts = m.score[0]?.[side - 1];
                            return (
                                <div key={side} className="flex items-center gap-[0.6vw] text-[1.35vw]">
                                    <span className={cn('min-w-0 flex-1 truncate font-semibold', m.winner === side && 'text-ball')}>{team.name}</span>
                                    <span className="tabular font-mono font-bold">{pts ?? (m.done ? 0 : '')}</span>
                                </div>
                            );
                        })}
                        {m.is_draw && <div className="text-[0.8vw] font-semibold text-sky-300">Empate</div>}
                    </div>
                ))}
            </div>
            <TimeUpOverlay show={alarm} onClose={closeAlarm} round={timer?.round} />
        </div>
    );
}
