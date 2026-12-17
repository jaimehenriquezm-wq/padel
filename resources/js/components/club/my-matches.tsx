import { PlayerAvatar } from '@/components/padel/player-avatar';
import { clp, ucfirst } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StandingRow } from '@/types';
import { Link } from '@inertiajs/react';
import { CalendarClock, ChevronRight, Crown, Hourglass, MapPin, Swords, Trophy } from 'lucide-react';

/** Persona tal como la entrega MyMatchesService. */
export interface MyPerson {
    id: number;
    name: string;
    photo: string | null;
    category: string | null;
    effectiveness: number | null;
    profile_url: string | null;
}

export interface MyMatch {
    id: number;
    round_label: string;
    stage: string;
    status: { value: string; label: string };
    scheduled_at: string | null;
    day: string | null;
    time: string | null;
    court: string | null;
    venue: string | null;
    partner: MyPerson | null;
    rivals_name: string;
    rivals: MyPerson[];
    score: string;
    result: 'won' | 'lost' | 'draw' | null;
}

export interface MyMatchesBlock {
    tournament: { name: string; slug: string; venue: string | null };
    category: { id: number; name: string; format: string; is_individual: boolean };
    registration: { id: number; name: string; status: string; waitlist: boolean; balance: number; looking_for_partner: boolean } | null;
    partner: MyPerson | null;
    drawn: boolean;
    next: MyMatch | null;
    upcoming: MyMatch[];
    results: MyMatch[];
    record: { played: number; won: number; lost: number };
    group: { name: string; qualifiers: number; rows: (StandingRow & { mine: boolean })[] } | null;
    individual: (Record<string, unknown> & { position: number; of: number; won: number; played: number }) | null;
    path: {
        steps: { id: number; label: string; rivals: string; score: string; result: 'won' | 'lost' | 'bye' | null }[];
        alive: boolean;
        champion: boolean;
    } | null;
}

/**
 * «Mis partidos»: próximo partido con rivales, resultados, tabla de mi grupo y camino en la llave.
 * `showTournament` agrega el nombre del torneo (en Mi cuenta, donde puede haber varios).
 */
export function MyMatches({ blocks, showTournament = false, className }: { blocks: MyMatchesBlock[]; showTournament?: boolean; className?: string }) {
    if (blocks.length === 0) return null;
    return (
        <section className={cn('space-y-4', className)}>
            {blocks.map((b) => (
                <Block key={b.category.id} b={b} showTournament={showTournament} />
            ))}
        </section>
    );
}

function Block({ b, showTournament }: { b: MyMatchesBlock; showTournament: boolean }) {
    const href = route('club.tournaments.show', { tournament: b.tournament.slug, categoria: b.category.id });
    return (
        <div className="border-club/25 from-club/[0.07] overflow-hidden rounded-2xl border-2 bg-gradient-to-br to-transparent">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
                <div className="min-w-0">
                    <div className="text-club text-[11px] font-bold tracking-wider uppercase">Mis partidos</div>
                    <div className="font-display truncate text-lg font-extrabold">
                        {showTournament ? (
                            <Link href={href} className="hover:underline">
                                {b.tournament.name}
                            </Link>
                        ) : (
                            b.category.name
                        )}
                    </div>
                    <div className="text-muted-foreground text-xs">
                        {showTournament && `${b.category.name} · `}
                        {b.category.format}
                        {b.partner && (
                            <>
                                {' · con '}
                                <PersonLink p={b.partner} />
                            </>
                        )}
                    </div>
                </div>
                {b.record.played > 0 && (
                    <div className="bg-card tabular rounded-xl px-3 py-1.5 text-center text-xs shadow-xs">
                        <span className="font-display text-base font-bold">{b.record.won}</span>
                        <span className="text-muted-foreground"> G · </span>
                        <span className="font-display text-base font-bold">{b.record.lost}</span>
                        <span className="text-muted-foreground"> P</span>
                    </div>
                )}
            </div>

            <div className="grid gap-4 p-4 sm:p-5">
                {b.registration?.waitlist && <Notice icon={Hourglass}>Estás en lista de espera. Te avisaremos si se libera un cupo.</Notice>}
                {b.registration?.looking_for_partner && <Notice icon={Hourglass}>Aún buscamos tu pareja. Te avisaremos por correo.</Notice>}
                {b.registration && b.registration.balance > 0 && !b.registration.waitlist && (
                    <Notice icon={Hourglass}>Por pagar: {clp(b.registration.balance)}.</Notice>
                )}

                {b.next ? (
                    <NextMatch m={b.next} individual={b.category.is_individual} />
                ) : !b.drawn ? (
                    <p className="text-muted-foreground text-sm">
                        Cuando se haga el sorteo verás aquí tu primer partido: día, hora, cancha y rivales.
                    </p>
                ) : b.path?.champion ? (
                    <Notice icon={Crown}>¡Campeones! Felicitaciones.</Notice>
                ) : b.results.length > 0 ? (
                    <p className="text-muted-foreground text-sm">No tienes partidos pendientes por ahora.</p>
                ) : null}

                {b.upcoming.length > 0 && (
                    <div>
                        <Heading>Después</Heading>
                        <ul className="grid gap-1.5">
                            {b.upcoming.map((m) => (
                                <li key={m.id} className="bg-card flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
                                    <span className="min-w-0 truncate">
                                        <span className="text-muted-foreground">{m.round_label} · </span>vs {m.rivals_name}
                                    </span>
                                    <span className="text-muted-foreground shrink-0 text-xs">{m.time ? `${m.day} ${m.time}` : 'Sin horario'}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {b.path && b.path.steps.length > 0 && (
                    <div>
                        <Heading>Mi camino en la llave</Heading>
                        <ol className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1">
                            {b.path.steps.map((s, i) => (
                                <li key={s.id} className="flex shrink-0 items-center gap-1.5">
                                    {i > 0 && <ChevronRight className="text-muted-foreground size-4" />}
                                    <span
                                        className={cn(
                                            'rounded-xl border px-3 py-1.5 text-xs',
                                            s.result === 'won' && 'border-club bg-club/10',
                                            s.result === 'lost' && 'border-rose-300 bg-rose-500/10',
                                            s.result === null && 'bg-card border-dashed',
                                        )}
                                    >
                                        <span className="block font-bold">{s.label}</span>
                                        <span className="text-muted-foreground block">
                                            {s.result === 'bye' ? 'Pasa directo' : `vs ${s.rivals}`}
                                            {s.score && ` · ${s.score}`}
                                        </span>
                                    </span>
                                </li>
                            ))}
                        </ol>
                        {!b.path.alive && <p className="text-muted-foreground mt-1.5 text-xs">Quedaron fuera de la llave. ¡Gracias por jugar!</p>}
                    </div>
                )}

                {b.group && (
                    <div>
                        <Heading>
                            Mi grupo · {b.group.name}
                            {b.group.qualifiers > 0 && <span className="font-normal normal-case"> (pasan {b.group.qualifiers})</span>}
                        </Heading>
                        <table className="tabular bg-card w-full overflow-hidden rounded-xl border text-sm">
                            <thead>
                                <tr className="text-muted-foreground border-b text-[11px] uppercase">
                                    <th className="w-7 py-1.5 pl-3 text-left">#</th>
                                    <th className="py-1.5 text-left">Pareja</th>
                                    <th className="w-8 py-1.5 text-center">PJ</th>
                                    <th className="w-8 py-1.5 text-center">G</th>
                                    <th className="w-10 py-1.5 pr-3 text-right">Pts</th>
                                </tr>
                            </thead>
                            <tbody>
                                {b.group.rows.map((r) => (
                                    <tr
                                        key={String(r.registration_id ?? r.name)}
                                        className={cn('border-b last:border-0', r.mine && 'bg-club/10 font-bold')}
                                    >
                                        <td className="py-1.5 pl-3">{r.position}</td>
                                        <td className="truncate py-1.5">
                                            {r.name}
                                            {r.mine && <span className="text-club ml-1 text-[10px] uppercase">Tú</span>}
                                        </td>
                                        <td className="text-center">{r.played}</td>
                                        <td className="text-center">{r.won}</td>
                                        <td className="pr-3 text-right">{r.points}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {b.individual && (
                    <div className="bg-card flex items-center gap-3 rounded-xl border px-3 py-2 text-sm">
                        <Trophy className="text-club size-5" />
                        Vas <strong className="font-display text-lg">{b.individual.position}º</strong> de {b.individual.of} · {b.individual.won} de{' '}
                        {b.individual.played} partidos ganados
                    </div>
                )}

                {b.results.length > 0 && (
                    <div>
                        <Heading>Mis resultados</Heading>
                        <ul className="grid gap-1.5">
                            {b.results.map((m) => (
                                <li key={m.id} className="bg-card flex items-center gap-2 rounded-xl border px-3 py-2 text-sm">
                                    <ResultBadge r={m.result} />
                                    <span className="min-w-0 flex-1 truncate">
                                        <span className="text-muted-foreground">{m.round_label} · </span>vs {m.rivals_name}
                                    </span>
                                    <span className="tabular shrink-0 font-mono text-xs font-semibold">{m.score}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        </div>
    );
}

function NextMatch({ m, individual }: { m: MyMatch; individual: boolean }) {
    const live = m.status.value === 'in_play';
    return (
        <div className="bg-card rounded-2xl border p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wide uppercase">
                    {live ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-600">
                            <span className="live-dot size-1.5 rounded-full bg-rose-500 text-rose-500" /> Jugando ahora
                        </span>
                    ) : (
                        <span className="text-club">Tu próximo partido</span>
                    )}
                    <span className="text-muted-foreground font-semibold normal-case">· {m.round_label}</span>
                </div>
            </div>
            <div className="mt-2 grid gap-1 text-sm">
                <div className="flex items-center gap-2">
                    <CalendarClock className="text-muted-foreground size-4" />
                    {m.time ? (
                        <span className="font-display text-lg font-bold">
                            {ucfirst(m.day)} · {m.time}
                        </span>
                    ) : (
                        <span className="text-muted-foreground">Horario por confirmar: te avisaremos cuando se programe.</span>
                    )}
                </div>
                {(m.court || m.venue) && (
                    <div className="text-muted-foreground flex items-center gap-2">
                        <MapPin className="size-4" />
                        {[m.court, m.venue].filter(Boolean).join(' · ')}
                    </div>
                )}
                {individual && m.partner && (
                    <div className="text-muted-foreground">
                        Juegas con <PersonLink p={m.partner} />
                    </div>
                )}
            </div>
            <div className="mt-3">
                <div className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                    <Swords className="size-3.5" /> Rivales
                </div>
                {m.rivals.length === 0 ? (
                    <p className="text-muted-foreground text-sm">{m.rivals_name}</p>
                ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                        {m.rivals.map((p) => (
                            <PersonCard key={p.id} p={p} />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function PersonCard({ p }: { p: MyPerson }) {
    const body = (
        <>
            <PlayerAvatar name={p.name} photo={p.photo} className="size-11" />
            <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="text-muted-foreground block text-xs">
                    {p.category ?? 'Sin categoría'}
                    {p.effectiveness !== null && ` · ${p.effectiveness}% de efectividad`}
                </span>
            </span>
        </>
    );
    const cls = 'bg-muted/40 flex items-center gap-3 rounded-xl border p-2.5';
    return p.profile_url ? (
        <Link href={p.profile_url} className={cn(cls, 'hover:border-club/40 transition')}>
            {body}
            <ChevronRight className="text-muted-foreground size-4" />
        </Link>
    ) : (
        <div className={cls}>{body}</div>
    );
}

function PersonLink({ p }: { p: MyPerson }) {
    return p.profile_url ? (
        <Link href={p.profile_url} className="hover:text-club font-semibold hover:underline">
            {p.name}
        </Link>
    ) : (
        <span className="font-semibold">{p.name}</span>
    );
}

function ResultBadge({ r }: { r: MyMatch['result'] }) {
    const map = {
        won: ['Ganado', 'bg-club text-white'],
        lost: ['Perdido', 'bg-rose-500/15 text-rose-700 dark:text-rose-300'],
        draw: ['Empate', 'bg-muted text-muted-foreground'],
    } as const;
    const [label, cls] = r ? map[r] : ['—', 'bg-muted'];
    return <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase', cls)}>{label}</span>;
}

function Heading({ children }: { children: React.ReactNode }) {
    return <div className="text-muted-foreground mb-1.5 text-xs font-bold tracking-wide uppercase">{children}</div>;
}

function Notice({ icon: Icon, children }: { icon: typeof Hourglass; children: React.ReactNode }) {
    return (
        <div className="bg-card flex items-center gap-2 rounded-xl border px-3 py-2 text-sm">
            <Icon className="size-4 shrink-0 text-amber-600" /> {children}
        </div>
    );
}
