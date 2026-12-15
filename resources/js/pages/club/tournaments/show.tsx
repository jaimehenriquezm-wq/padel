import { matchHref, useAutoRefresh } from '@/components/club/live';
import { Bracket } from '@/components/padel/bracket';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge, LiveBadge } from '@/components/padel/enum-badge';
import { Field } from '@/components/padel/field';
import { MatchCard } from '@/components/padel/match-card';
import { IndividualTable, StandingsTable } from '@/components/padel/standings-table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import ClubLayout from '@/layouts/club-layout';
import { useAuthLinks } from '@/lib/auth-links';
import { clp, dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Category, Match, SharedData, StandingRow, Tournament } from '@/types';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarClock,
    CalendarDays,
    CheckCircle2,
    ChevronDown,
    Clock,
    Gift,
    Hourglass,
    ListOrdered,
    MapPin,
    ScrollText,
    Shuffle,
    Swords,
    Ticket,
    Tv,
    UserPlus,
    Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

export type IndividualRow = {
    user_id: number;
    name: string;
    short?: string;
    played: number;
    won: number;
    points_for: number;
    points_against: number;
    diff: number;
    position: number;
};

export type CategoryData = Omit<Category, 'rounds'> & {
    planned_rounds: number | null;
    teams: { id: number; name: string; full_name: string; seed: number | null; status: string }[];
    waitlist: number;
    spots_left: number;
    groups: { id: number; name: string; standings: StandingRow[]; matches: Match[] }[];
    knockout: Match[];
    consolation: Match[];
    rounds: { round: number; matches: Match[] }[];
    individual: IndividualRow[];
    registration_open: boolean;
    my_registration: { id: number; name: string; status: string; balance: number; waitlist: boolean; can_cancel: boolean } | null;
};

export type ScheduleMatch = Match & { category: string | null; category_id: number };

interface Props {
    tournament: Tournament;
    categories: CategoryData[];
    schedule: ScheduleMatch[];
    live_count: number;
    progress: { played: number; total: number };
}

const SCHEDULE = 'programacion';

export default function TournamentShow({ tournament, categories, schedule, live_count, progress }: Props) {
    const inProgress = tournament.status.value === 'in_progress';
    useAutoRefresh(['categories', 'schedule', 'live_count', 'progress'], 20000, live_count > 0 || inProgress);

    const [tab, setTab] = useState<string>(() => {
        if (typeof window !== 'undefined') {
            const q = new URLSearchParams(window.location.search).get('categoria');
            if (q && categories.some((c) => String(c.id) === q)) return q;
        }
        if (live_count > 0 && schedule.length > 0) return SCHEDULE;
        return categories[0] ? String(categories[0].id) : SCHEDULE;
    });
    const showSchedule = tab === SCHEDULE && schedule.length > 0;
    // Si la pestaña de programación quedó vacía, se vuelve a la primera categoría (o al aviso de «sin categorías»).
    const current = categories.find((c) => String(c.id) === tab) ?? (showSchedule ? undefined : categories[0]);
    const pct = progress.total > 0 ? Math.round((progress.played / progress.total) * 100) : 0;
    const liveByCategory = useMemo(() => {
        const map: Record<number, number> = {};
        schedule.forEach((m) => {
            if (m.status.value === 'in_play') map[m.category_id] = (map[m.category_id] ?? 0) + 1;
        });
        return map;
    }, [schedule]);

    const hero = (
        <section className="bg-court-pattern relative overflow-hidden text-white">
            {tournament.cover && <img src={tournament.cover} alt="" className="absolute inset-0 size-full object-cover opacity-20" />}
            <div className="relative mx-auto max-w-6xl px-4 pt-6 pb-8 sm:pt-8 sm:pb-10">
                <div className="flex items-center justify-between gap-3">
                    <Link
                        href={route('club.tournaments')}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/70 hover:text-white"
                    >
                        <ArrowLeft className="size-4" /> Torneos
                    </Link>
                    {(inProgress || live_count > 0) && (
                        <a
                            href={route('club.tournaments.tv', { tournament: tournament.slug })}
                            target="_blank"
                            rel="noreferrer"
                            className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/80 ring-1 ring-white/15 hover:bg-white/20 sm:inline-flex"
                        >
                            <Tv className="size-3.5" /> Modo TV
                        </a>
                    )}
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                    {live_count > 0 ? (
                        <LiveBadge label={`${live_count} en juego`} />
                    ) : tournament.registration_open ? (
                        <span className="bg-ball text-ball-foreground rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase">
                            Inscripciones abiertas
                        </span>
                    ) : (
                        <EnumBadge value={tournament.status} className="bg-white/90" />
                    )}
                    <span className="text-xs font-semibold tracking-wider text-white/60 uppercase">{tournament.type.label}</span>
                </div>
                <h1 className="font-display mt-2 text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl">{tournament.name}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/75">
                    <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="size-4" /> {tournament.date_range}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <Users className="size-4" /> {categories.length} {categories.length === 1 ? 'categoría' : 'categorías'}
                    </span>
                    {tournament.registration_open && tournament.registration_closes_at && (
                        <span className="inline-flex items-center gap-1.5">
                            <Clock className="size-4" /> Inscripciones hasta el{' '}
                            {dateLabel(tournament.registration_closes_at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                        </span>
                    )}
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                    {progress.total > 0 && (
                        <div className="max-w-xl">
                            <div className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-white/70">
                                <span>Avance del torneo</span>
                                <span className="tabular">
                                    <strong className="text-base text-white">{progress.played}</strong> de {progress.total} partidos · {pct}%
                                </span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                                <div
                                    className="from-club to-ball h-full rounded-full bg-gradient-to-r transition-all duration-700"
                                    style={{ width: `${pct}%` }}
                                />
                            </div>
                        </div>
                    )}
                    {tournament.prizes && (
                        <div className="flex max-w-sm items-start gap-3 rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/15 backdrop-blur">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-amber-950">
                                <Gift className="size-5" />
                            </div>
                            <div className="min-w-0 text-sm">
                                <div className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">Premios</div>
                                <div className="line-clamp-3 whitespace-pre-line text-white/85">{tournament.prizes}</div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );

    return (
        <ClubLayout title={tournament.name} hero={hero}>
            {/* Selector de categoría / programación */}
            <div className="bg-background/90 sticky top-16 z-20 -mx-4 -mt-8 mb-6 border-b px-4 py-3 backdrop-blur-md">
                <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4">
                    {categories.map((c) => {
                        const active = current?.id === c.id && !showSchedule;
                        const live = liveByCategory[c.id] ?? 0;
                        return (
                            <button
                                key={c.id}
                                onClick={() => setTab(String(c.id))}
                                className={cn(
                                    'relative flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold whitespace-nowrap transition',
                                    active
                                        ? 'bg-court dark:bg-primary dark:text-primary-foreground text-white shadow-md'
                                        : 'bg-muted text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {c.name}
                                {live > 0 && <span className="live-dot size-1.5 rounded-full bg-rose-500 text-rose-500" />}
                            </button>
                        );
                    })}
                    {schedule.length > 0 && (
                        <button
                            onClick={() => setTab(SCHEDULE)}
                            className={cn(
                                'flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold whitespace-nowrap ring-1 transition ring-inset',
                                tab === SCHEDULE ? 'bg-club ring-club text-white' : 'text-club ring-club/40 hover:bg-club/10',
                            )}
                        >
                            <CalendarClock className="size-4" /> Programación
                        </button>
                    )}
                </div>
            </div>

            {showSchedule ? (
                <ScheduleView schedule={schedule} slug={tournament.slug} />
            ) : current ? (
                <CategoryView key={current.id} cat={current} tournament={tournament} />
            ) : (
                <EmptyState icon={Users} title="Este torneo aún no tiene categorías" />
            )}

            {(tournament.description || tournament.rules) && (
                <Collapsible className="bg-card mt-10 rounded-2xl border shadow-xs">
                    <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 p-5 text-left">
                        <span className="flex items-center gap-2 font-bold">
                            <ScrollText className="text-club size-4" /> Bases del torneo
                        </span>
                        <ChevronDown className="text-muted-foreground size-5 transition group-data-[state=open]:rotate-180" />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <div className="text-muted-foreground space-y-4 border-t px-5 py-4 text-sm leading-relaxed whitespace-pre-line">
                            {tournament.description && <p>{tournament.description}</p>}
                            {tournament.rules && <p>{tournament.rules}</p>}
                        </div>
                    </CollapsibleContent>
                </Collapsible>
            )}
        </ClubLayout>
    );
}

/* ───────────────────────── Categoría ───────────────────────── */

function CategoryView({ cat, tournament }: { cat: CategoryData; tournament: Tournament }) {
    const { auth } = usePage<SharedData>().props;
    const href = (m: Match) => (m.ready || m.done ? matchHref(tournament.slug, m.id) : undefined);
    const hasDraw = cat.groups.length > 0 || cat.knockout.length > 0 || cat.rounds.length > 0 || cat.consolation.length > 0;
    const unit = cat.is_individual ? 'jugadores' : 'parejas';

    return (
        <div className="space-y-10">
            {/* Ficha */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h2 className="font-display text-2xl font-extrabold sm:text-3xl">{cat.full_name}</h2>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {!cat.full_name.includes(cat.gender.label) && <EnumBadge value={cat.gender} />}
                        <EnumBadge tone="gray">{cat.format.label}</EnumBadge>
                        {cat.price > 0 && (
                            <EnumBadge tone="primary">
                                {clp(cat.price)} {cat.is_individual ? 'por jugador' : 'por pareja'}
                            </EnumBadge>
                        )}
                        {!cat.is_points && (
                            <span className="text-muted-foreground ml-1 text-xs">
                                {cat.match_format.sets === 1 ? '1 set' : `Al mejor de ${cat.match_format.sets} sets`}
                                {cat.match_format.golden_point ? ' · punto de oro' : ''}
                                {cat.match_format.super_tiebreak ? ' · súper tie-break' : ''}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {(cat.registration_open || cat.my_registration) && <RegistrationPanel cat={cat} tournament={tournament} loggedIn={!!auth.user} />}

            {!hasDraw && (
                <EmptyState
                    icon={Shuffle}
                    title="El sorteo aún no se realiza"
                    description={`Cuando se cierren las inscripciones publicaremos aquí ${cat.is_individual ? 'las rondas' : 'los cuadros'} y la programación.`}
                />
            )}

            {/* Americano / mexicano */}
            {cat.individual.length > 0 && (
                <section>
                    <SectionHead icon={ListOrdered} title="Tabla individual" hint={auth.user ? 'Tu fila aparece destacada' : undefined} />
                    <IndividualTable rows={cat.individual} highlight={auth.user?.id ?? null} />
                </section>
            )}
            {cat.rounds.length > 0 && <RoundsView rounds={cat.rounds} planned={cat.planned_rounds} href={href} myId={auth.user?.id} />}

            {/* Grupos */}
            {cat.groups.length > 0 && (
                <section>
                    <SectionHead
                        icon={Users}
                        title="Fase de grupos"
                        hint={cat.qualifiers_per_group > 0 ? `Clasifican ${cat.qualifiers_per_group} por grupo` : undefined}
                    />
                    <div className="grid gap-5 lg:grid-cols-2">
                        {cat.groups.map((g) => (
                            <div key={g.id} className="space-y-2.5">
                                <StandingsTable rows={g.standings} qualifiers={cat.qualifiers_per_group} title={g.name} />
                                {g.matches.length > 0 && (
                                    <Collapsible defaultOpen={g.matches.some((m) => m.status.value === 'in_play' || !m.done)}>
                                        <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground flex w-full items-center justify-between rounded-lg px-1 py-1 text-xs font-bold tracking-wide uppercase">
                                            Partidos ({g.matches.filter((m) => m.done).length}/{g.matches.length})
                                            <ChevronDown className="size-4 transition group-data-[state=open]:rotate-180" />
                                        </CollapsibleTrigger>
                                        <CollapsibleContent>
                                            <div className="mt-1 grid gap-2 sm:grid-cols-2">
                                                {g.matches.map((m) => (
                                                    <MatchCard key={m.id} match={m} compact href={href(m)} label={`Fecha ${m.round}`} />
                                                ))}
                                            </div>
                                        </CollapsibleContent>
                                    </Collapsible>
                                )}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Llaves */}
            {cat.knockout.length > 0 && (
                <section>
                    <SectionHead icon={Swords} title="Cuadro final" hint="Toca un partido para ver el detalle" />
                    <div className="from-muted/60 to-card rounded-2xl border bg-gradient-to-br p-4">
                        <Bracket matches={cat.knockout} matchHref={href} />
                    </div>
                </section>
            )}
            {cat.consolation.length > 0 && (
                <section>
                    <SectionHead icon={Swords} title="Cuadro de consolación" />
                    <div className="bg-muted/30 rounded-2xl border p-4">
                        <Bracket matches={cat.consolation} matchHref={href} />
                    </div>
                </section>
            )}

            {/* Inscritos */}
            {cat.teams.length > 0 && (
                <Collapsible defaultOpen={!hasDraw}>
                    <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 border-b pb-2 text-left">
                        <span className="flex items-center gap-2 text-lg font-bold">
                            <Users className="text-club size-5" /> Inscritos
                            <span className="tabular bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs font-semibold">
                                {cat.teams.length}/{cat.capacity} {unit}
                            </span>
                        </span>
                        <ChevronDown className="text-muted-foreground size-5 transition group-data-[state=open]:rotate-180" />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {cat.teams.map((t, i) => (
                                <div key={t.id} className="bg-card flex items-center gap-3 rounded-xl border px-3 py-2.5">
                                    <span
                                        className={cn(
                                            'tabular flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                                            t.seed ? 'bg-ball text-ball-foreground' : 'bg-muted text-muted-foreground',
                                        )}
                                        title={t.seed ? `Cabeza de serie ${t.seed}` : undefined}
                                    >
                                        {t.seed ?? i + 1}
                                    </span>
                                    <span className="min-w-0 truncate text-sm font-medium" title={t.full_name}>
                                        {t.full_name || t.name}
                                    </span>
                                </div>
                            ))}
                        </div>
                        {cat.waitlist > 0 && <p className="text-muted-foreground mt-2 text-xs">Además hay {cat.waitlist} en lista de espera.</p>}
                    </CollapsibleContent>
                </Collapsible>
            )}
        </div>
    );
}

function SectionHead({ icon: Icon, title, hint }: { icon: React.ComponentType<{ className?: string }>; title: string; hint?: string }) {
    return (
        <div className="mb-3 flex items-end justify-between gap-2">
            <h3 className="flex items-center gap-2 text-lg font-bold">
                <Icon className="text-club size-5" /> {title}
            </h3>
            {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
        </div>
    );
}

function RoundsView({
    rounds,
    planned,
    href,
    myId,
}: {
    rounds: CategoryData['rounds'];
    planned: number | null;
    href: (m: Match) => string | undefined;
    myId?: number;
}) {
    const firstOpen = rounds.findIndex((r) => r.matches.some((m) => !m.done));
    const [sel, setSel] = useState(firstOpen === -1 ? rounds.length - 1 : firstOpen);
    const round = rounds[Math.min(sel, rounds.length - 1)];

    return (
        <section>
            <SectionHead
                icon={Shuffle}
                title="Rondas"
                hint={planned ? `${rounds.filter((r) => r.matches.every((m) => m.done)).length} de ${planned} jugadas` : undefined}
            />
            <div className="scrollbar-none mb-3 flex gap-1.5 overflow-x-auto">
                {rounds.map((r, i) => {
                    const done = r.matches.every((m) => m.done);
                    const live = r.matches.some((m) => m.status.value === 'in_play');
                    return (
                        <button
                            key={r.round}
                            onClick={() => setSel(i)}
                            className={cn(
                                'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition',
                                i === sel ? 'bg-club text-white' : 'bg-muted text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Ronda {r.round}
                            {live ? (
                                <span className="live-dot size-1.5 rounded-full bg-rose-500 text-rose-500" />
                            ) : done ? (
                                <CheckCircle2 className="size-3.5 opacity-70" />
                            ) : null}
                        </button>
                    );
                })}
            </div>
            {round && (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {round.matches.map((m) => {
                        const mine = myId !== undefined && [...m.team1.players, ...m.team2.players].includes(myId);
                        return (
                            <MatchCard
                                key={m.id}
                                match={m}
                                href={href(m)}
                                label={m.court ?? `Partido ${m.position}`}
                                className={cn(mine && 'ring-club ring-2')}
                            />
                        );
                    })}
                </div>
            )}
        </section>
    );
}

/* ───────────────────────── Inscripción ───────────────────────── */

function RegistrationPanel({ cat, tournament, loggedIn }: { cat: CategoryData; tournament: Tournament; loggedIn: boolean }) {
    const authLinks = useAuthLinks();
    const [open, setOpen] = useState(false);
    const full = cat.spots_left <= 0;
    const used = cat.capacity - cat.spots_left;
    const fill = cat.capacity > 0 ? Math.min(100, Math.round((used / cat.capacity) * 100)) : 0;

    return (
        <div className="border-club/25 from-club/[0.07] overflow-hidden rounded-2xl border-2 bg-gradient-to-br to-transparent">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-bold">
                        <Ticket className="text-club size-5" /> {cat.registration_open ? 'Inscripciones abiertas' : 'Inscripciones cerradas'}
                    </div>
                    <div className="mt-2 max-w-sm">
                        <div className="text-muted-foreground mb-1 flex justify-between text-xs">
                            <span>{full ? 'Cupos completos' : `Quedan ${cat.spots_left} ${cat.spots_left === 1 ? 'cupo' : 'cupos'}`}</span>
                            <span className="tabular">
                                {used}/{cat.capacity}
                            </span>
                        </div>
                        <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                            <div className={cn('h-full rounded-full', full ? 'bg-amber-500' : 'bg-club')} style={{ width: `${fill}%` }} />
                        </div>
                        {cat.waitlist > 0 && <div className="text-muted-foreground mt-1 text-xs">{cat.waitlist} en lista de espera</div>}
                    </div>
                </div>
                {cat.my_registration ? (
                    <div className="bg-card ring-club/20 flex items-start gap-3 rounded-xl p-3 shadow-xs ring-1">
                        {cat.my_registration.waitlist ? (
                            <Hourglass className="mt-0.5 size-5 shrink-0 text-amber-600" />
                        ) : (
                            <CheckCircle2 className="text-club mt-0.5 size-5 shrink-0" />
                        )}
                        <div className="text-sm">
                            <div className="font-bold">{cat.my_registration.waitlist ? 'Estás en lista de espera' : 'Ya estás inscrito'}</div>
                            <div className="text-muted-foreground">
                                {cat.my_registration.name} · {cat.my_registration.status}
                            </div>
                            {cat.my_registration.balance > 0 && !cat.my_registration.waitlist && (
                                <div className="mt-0.5 font-semibold text-amber-600">Por pagar en el club: {clp(cat.my_registration.balance)}</div>
                            )}
                            {cat.my_registration.can_cancel && <CancelRegistration tournament={tournament} registrationId={cat.my_registration.id} />}
                        </div>
                    </div>
                ) : !cat.registration_open ? null : loggedIn ? (
                    <Button size="lg" className="bg-club hover:bg-club/90 h-12 rounded-full px-6 font-bold text-white" onClick={() => setOpen(true)}>
                        <UserPlus className="size-5" /> {full ? 'Entrar a lista de espera' : 'Inscribirme'}
                    </Button>
                ) : (
                    <div className="flex flex-col items-start gap-1.5 sm:items-end">
                        <Button asChild size="lg" className="bg-club hover:bg-club/90 h-12 rounded-full px-6 font-bold text-white">
                            <Link href={authLinks.login}>
                                <UserPlus className="size-5" /> Ingresa para inscribirte
                            </Link>
                        </Button>
                        <Link href={authLinks.register} className="text-muted-foreground hover:text-foreground text-xs">
                            ¿No tienes cuenta? <span className="text-club font-semibold">Regístrate gratis</span>
                        </Link>
                    </div>
                )}
            </div>
            {loggedIn && !cat.my_registration && cat.registration_open && (
                <RegisterDialog open={open} onOpenChange={setOpen} cat={cat} tournament={tournament} full={full} />
            )}
        </div>
    );
}

function CancelRegistration({ tournament, registrationId }: { tournament: Tournament; registrationId: number }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const cancel = () => {
        setBusy(true);
        router.post(
            route('club.tournaments.cancel', { tournament: tournament.slug, registration: registrationId }),
            {},
            { preserveScroll: true, onFinish: () => (setBusy(false), setOpen(false)) },
        );
    };
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="text-muted-foreground hover:text-destructive mt-1.5 text-xs font-semibold underline"
            >
                Cancelar inscripción
            </button>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>Cancelar inscripción</DialogTitle>
                    <DialogDescription>
                        Liberas tu cupo en {tournament.name}. Si cambias de opinión, puedes volver a inscribirte mientras sigan abiertas las
                        inscripciones.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-2">
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                        Volver
                    </Button>
                    <Button type="button" variant="destructive" disabled={busy} onClick={cancel}>
                        Cancelar inscripción
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function RegisterDialog({
    open,
    onOpenChange,
    cat,
    tournament,
    full,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    cat: CategoryData;
    tournament: Tournament;
    full: boolean;
}) {
    const form = useForm({ category_id: cat.id, partner_email: '', partner_name: '', looking_for_partner: false as boolean });
    useEffect(() => {
        if (!open) form.clearErrors();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(route('club.tournaments.register', { tournament: tournament.slug }), {
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
                form.reset();
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle>Inscripción · {cat.full_name}</DialogTitle>
                        <DialogDescription>
                            {tournament.name}
                            {cat.price > 0 ? ` · ${clp(cat.price)} que se pagan en el club.` : '.'}
                            {full && ' La categoría está llena: quedarás en lista de espera.'}
                        </DialogDescription>
                    </DialogHeader>

                    {!cat.is_individual && (
                        <>
                            <div className="grid gap-3">
                                <Field
                                    label="Correo de tu pareja"
                                    error={form.errors.partner_email}
                                    htmlFor="partner_email"
                                    hint="Si no tiene cuenta, la creamos con este correo."
                                >
                                    <Input
                                        id="partner_email"
                                        type="email"
                                        inputMode="email"
                                        autoComplete="off"
                                        placeholder="pareja@correo.cl"
                                        value={form.data.partner_email}
                                        disabled={form.data.looking_for_partner}
                                        onChange={(e) => form.setData('partner_email', e.target.value)}
                                    />
                                </Field>
                                <Field label="Nombre de tu pareja" error={form.errors.partner_name} htmlFor="partner_name">
                                    <Input
                                        id="partner_name"
                                        placeholder="Nombre y apellido"
                                        value={form.data.partner_name}
                                        disabled={form.data.looking_for_partner}
                                        onChange={(e) => form.setData('partner_name', e.target.value)}
                                    />
                                </Field>
                            </div>
                            <Label
                                htmlFor="looking"
                                className="has-[[data-state=checked]]:border-club has-[[data-state=checked]]:bg-club/5 flex cursor-pointer items-start gap-3 rounded-xl border p-3 font-normal"
                            >
                                <Checkbox
                                    id="looking"
                                    checked={form.data.looking_for_partner}
                                    onCheckedChange={(v) => {
                                        form.setData((d) => ({
                                            ...d,
                                            looking_for_partner: v === true,
                                            partner_email: v === true ? '' : d.partner_email,
                                            partner_name: v === true ? '' : d.partner_name,
                                        }));
                                    }}
                                    className="mt-0.5"
                                />
                                <span>
                                    <span className="block text-sm font-semibold">Busco pareja</span>
                                    <span className="text-muted-foreground block text-xs">El club te ayudará a encontrar compañero de tu nivel.</span>
                                </span>
                            </Label>
                        </>
                    )}
                    {form.errors.category_id && <p className="text-destructive text-sm">{form.errors.category_id}</p>}

                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing} className="bg-club hover:bg-club/90 text-white">
                            {full ? 'Entrar a lista de espera' : 'Confirmar inscripción'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/* ───────────────────────── Programación ───────────────────────── */

function ScheduleView({ schedule, slug }: { schedule: ScheduleMatch[]; slug: string }) {
    const [pendingOnly, setPendingOnly] = useState(false);
    const live = schedule.filter((m) => m.status.value === 'in_play');
    const rest = schedule.filter((m) => m.status.value !== 'in_play' && m.status.value !== 'bye' && (!pendingOnly || !m.done));

    const days = useMemo(() => {
        const out: { key: string; label: string; times: { time: string; matches: ScheduleMatch[] }[] }[] = [];
        rest.forEach((m) => {
            const key = (m.scheduled_at ?? '').slice(0, 10);
            let day = out.find((d) => d.key === key);
            if (!day) {
                day = { key, label: key ? dateLabel(key, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Sin fecha', times: [] };
                out.push(day);
            }
            const time = m.time ?? '—';
            let slot = day.times.find((t) => t.time === time);
            if (!slot) {
                slot = { time, matches: [] };
                day.times.push(slot);
            }
            slot.matches.push(m);
        });
        return out;
    }, [rest]);

    const label = (m: ScheduleMatch) => [m.category, m.round_label].filter(Boolean).join(' · ');

    return (
        <div className="space-y-8">
            {live.length > 0 && (
                <section className="rounded-2xl bg-rose-500/[0.06] p-4 ring-1 ring-rose-500/20">
                    <div className="mb-3 flex items-center gap-2">
                        <LiveBadge />
                        <h3 className="font-bold">Ahora en cancha</h3>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {live.map((m) => (
                            <div key={m.id}>
                                <div className="text-muted-foreground mb-1 flex items-center gap-1 text-xs font-semibold">
                                    <MapPin className="size-3" /> {m.court ?? 'Cancha por definir'}
                                </div>
                                <MatchCard match={m} href={matchHref(slug, m.id)} label={label(m)} />
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <div className="flex items-center justify-end gap-2">
                <Label htmlFor="pending-only" className="text-muted-foreground text-sm">
                    Ocultar partidos jugados
                </Label>
                <Switch id="pending-only" checked={pendingOnly} onCheckedChange={setPendingOnly} />
            </div>

            {days.length === 0 && <EmptyState icon={CalendarClock} title="No quedan partidos por jugar" />}

            {days.map((d) => (
                <section key={d.key}>
                    <h3 className="bg-court dark:bg-primary dark:text-primary-foreground sticky top-[7.5rem] z-10 mb-3 inline-flex rounded-full px-3.5 py-1 text-sm font-bold text-white capitalize shadow-sm">
                        {d.label}
                    </h3>
                    <div className="space-y-4">
                        {d.times.map((t) => (
                            <div key={t.time} className="grid grid-cols-[3.5rem_1fr] gap-3 sm:grid-cols-[4.5rem_1fr]">
                                <div className="tabular font-display pt-1 text-lg font-bold sm:text-xl">{t.time}</div>
                                <div className="border-club/25 grid gap-2 border-l-2 pl-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {t.matches.map((m) => (
                                        <MatchCard
                                            key={m.id}
                                            match={m}
                                            href={matchHref(slug, m.id)}
                                            label={label(m)}
                                            className={cn(m.done && 'opacity-80')}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}
