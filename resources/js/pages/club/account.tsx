import { useAutoRefresh } from '@/components/club/live';
import { MyMatches, type MyMatchesBlock } from '@/components/club/my-matches';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { SectionTitle } from '@/components/padel/page-header';
import { PhotoPrompt } from '@/components/padel/photo-prompt';
import { Button } from '@/components/ui/button';
import ClubLayout from '@/layouts/club-layout';
import { clp, dateLabel, initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Registration, Reservation, Sanction, SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    CalendarCheck,
    CalendarPlus,
    CircleDollarSign,
    Clock,
    GraduationCap,
    History,
    MapPin,
    ShieldAlert,
    Star,
    Trophy,
    Users,
    Wallet,
} from 'lucide-react';

type Upcoming = Reservation & { can_cancel: boolean; free_cancel: boolean };

interface Props {
    member: { category: string | null; is_member: boolean; member_until: string | null; since: string | null };
    upcoming: Upcoming[];
    past: Reservation[];
    registrations: (Registration & { tournament: string; tournament_slug: string; category: string })[];
    ranking: { points: number; position: number | null; category: string | null };
    balance: number;
    sanction: Sanction | null;
    free_cancel_hours: number;
    /** «Mis partidos» de los torneos en curso o con inscripciones abiertas. */
    my_matches?: MyMatchesBlock[];
    coach: {
        agenda: Reservation[];
        month: { classes: number; amount: number };
        settlements: { id: number; period: string; hours: number; classes: number; total: number; status: string; paid_at: string | null }[];
    } | null;
}

export default function Account({
    member,
    upcoming,
    past,
    registrations,
    ranking,
    balance,
    sanction,
    free_cancel_hours,
    coach,
    my_matches = [],
}: Props) {
    // Se actualiza solo mientras haya partidos por jugar (horarios y resultados del día).
    useAutoRefresh(
        ['my_matches'],
        30000,
        my_matches.some((b) => b.drawn && (b.next !== null || b.upcoming.length > 0)),
    );
    const { auth, club } = usePage<SharedData>().props;
    const user = auth.user!;

    const hero = (
        <section className="bg-court-pattern text-white">
            <div className="mx-auto max-w-5xl px-4 pt-8 pb-8 sm:pt-12">
                <div className="text-ball text-xs font-bold tracking-[0.2em] uppercase">Mi cuenta</div>
                {/* Carnet */}
                <div className="from-club via-club/80 to-court relative mt-4 overflow-hidden rounded-3xl bg-gradient-to-br p-5 shadow-2xl ring-1 shadow-black/30 ring-white/15 sm:p-7">
                    <div className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full border-[18px] border-white/[0.07]" />
                    <div className="border-ball/15 pointer-events-none absolute -right-4 -bottom-24 size-56 rounded-full border-[18px]" />
                    <div className="relative flex items-start justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-4">
                            <div className="font-display text-court flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white text-xl font-extrabold sm:size-16 sm:text-2xl">
                                {auth.user?.photo ? <img src={auth.user.photo} alt="" className="size-full object-cover" /> : initials(user.name)}
                            </div>
                            <div className="min-w-0">
                                <h1 className="font-display truncate text-2xl font-extrabold sm:text-3xl">{user.name}</h1>
                                <div className="text-sm text-white/75">{club?.name}</div>
                                <div className="mt-1 flex gap-3 text-xs font-semibold text-white/80">
                                    <Link href={route('profile.edit')} className="hover:text-white hover:underline">
                                        Mis datos y foto
                                    </Link>
                                    <Link href={route('password.edit')} className="hover:text-white hover:underline">
                                        Cambiar contraseña
                                    </Link>
                                </div>
                            </div>
                        </div>
                        {member.is_member && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-xs font-extrabold text-amber-950 uppercase">
                                <Star className="size-3.5 fill-current" /> Socio
                            </span>
                        )}
                    </div>
                    <div className="relative mt-6 grid grid-cols-3 gap-3 text-sm">
                        <CardField label="Categoría" value={member.category ?? 'Sin asignar'} />
                        <CardField
                            label={member.is_member ? 'Socio hasta' : 'Membresía'}
                            value={member.is_member ? (member.member_until ?? 'Vigente') : 'Jugador'}
                        />
                        <CardField label="Desde" value={member.since ?? '—'} />
                    </div>
                </div>
            </div>
        </section>
    );

    return (
        <ClubLayout title="Mi cuenta" hero={hero}>
            <div className="mx-auto max-w-5xl space-y-8">
                <PhotoPrompt />
                {sanction && (
                    <div className="flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                        <ShieldAlert className="mt-0.5 size-5 shrink-0" />
                        <div className="text-sm">
                            <div className="font-bold">Tienes una sanción activa</div>
                            <p className="mt-0.5">{sanction.summary}</p>
                            {sanction.description && <p className="mt-1 opacity-80">{sanction.description}</p>}
                        </div>
                    </div>
                )}

                {/* Cifras */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <Link
                        href={route('club.ranking', ranking.category ? { categoria: ranking.category } : {})}
                        className="group bg-card hover:border-club/40 rounded-2xl border p-4 shadow-xs transition"
                    >
                        <div className="text-muted-foreground flex items-center justify-between text-xs font-semibold tracking-wide uppercase">
                            Ranking <Trophy className="text-club size-4" />
                        </div>
                        <div className="tabular font-display mt-1.5 text-3xl font-extrabold">{ranking.position ? `${ranking.position}º` : '—'}</div>
                        <div className="text-muted-foreground text-xs">{ranking.category ? `en ${ranking.category}` : 'Sin categoría'}</div>
                    </Link>
                    <div className="bg-card rounded-2xl border p-4 shadow-xs">
                        <div className="text-muted-foreground flex items-center justify-between text-xs font-semibold tracking-wide uppercase">
                            Puntos <Star className="size-4 text-amber-500" />
                        </div>
                        <div className="tabular font-display mt-1.5 text-3xl font-extrabold">{ranking.points}</div>
                        <div className="text-muted-foreground text-xs">puntos vigentes</div>
                    </div>
                    <div
                        className={cn(
                            'col-span-2 rounded-2xl border p-4 shadow-xs sm:col-span-1',
                            balance > 0 ? 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10' : 'bg-card',
                        )}
                    >
                        <div className="text-muted-foreground flex items-center justify-between text-xs font-semibold tracking-wide uppercase">
                            Saldo <Wallet className={cn('size-4', balance > 0 ? 'text-amber-600' : 'text-emerald-600')} />
                        </div>
                        <div
                            className={cn('tabular font-display mt-1.5 text-3xl font-extrabold', balance > 0 && 'text-amber-700 dark:text-amber-300')}
                        >
                            {clp(balance)}
                        </div>
                        <div className="text-muted-foreground text-xs">{balance > 0 ? 'Pendiente de pago en el club' : 'Estás al día'}</div>
                    </div>
                </div>

                {/* Mis partidos de los torneos en que juego */}
                <MyMatches blocks={my_matches} showTournament />

                <div className="grid gap-8 lg:grid-cols-5">
                    <div className="space-y-8 lg:col-span-3">
                        {/* Próximas reservas (un club «Solo torneos» no tiene reservas) */}
                        {club?.edition !== 'tournaments' && (
                            <section>
                                <SectionTitle
                                    action={
                                        club?.online_booking && (
                                            <Button asChild size="sm" className="bg-club hover:bg-club/90 rounded-full text-white">
                                                <Link href={route('club.booking')}>
                                                    <CalendarPlus /> Reservar
                                                </Link>
                                            </Button>
                                        )
                                    }
                                >
                                    <span className="flex items-center gap-2 text-lg">
                                        <CalendarCheck className="text-club size-5" /> Próximas reservas
                                    </span>
                                </SectionTitle>
                                {upcoming.length === 0 ? (
                                    <EmptyState
                                        icon={CalendarCheck}
                                        title="No tienes reservas próximas"
                                        description={
                                            club?.online_booking
                                                ? 'Reserva tu cancha en pocos pasos.'
                                                : `Para reservar, comunícate con el club${club?.phone ? ` al ${club.phone}` : club?.whatsapp ? ` por WhatsApp al ${club.whatsapp}` : ''}.`
                                        }
                                        action={
                                            club?.online_booking ? (
                                                <Button asChild className="bg-club hover:bg-club/90 rounded-full text-white">
                                                    <Link href={route('club.booking')}>
                                                        <CalendarPlus /> Reservar cancha
                                                    </Link>
                                                </Button>
                                            ) : club?.whatsapp_url ? (
                                                <Button asChild variant="outline" className="rounded-full">
                                                    <a href={club.whatsapp_url} target="_blank" rel="noreferrer">
                                                        Escribir por WhatsApp
                                                    </a>
                                                </Button>
                                            ) : club?.phone ? (
                                                <Button asChild variant="outline" className="rounded-full">
                                                    <a href={`tel:${club.phone}`}>Llamar al club</a>
                                                </Button>
                                            ) : undefined
                                        }
                                    />
                                ) : (
                                    <div className="space-y-3">
                                        {upcoming.map((r) => (
                                            <ReservationTicket key={r.id} r={r}>
                                                {r.can_cancel && (
                                                    <ConfirmAction
                                                        href={route('club.account.cancel', { reservation: r.id })}
                                                        title="¿Cancelar esta reserva?"
                                                        description={
                                                            r.free_cancel ? (
                                                                'La cancelación es sin cargo.'
                                                            ) : (
                                                                <span className="font-medium text-amber-700 dark:text-amber-300">
                                                                    Faltan menos de {free_cancel_hours} horas: al cancelar ahora se aplica un cargo
                                                                    según la política del club.
                                                                </span>
                                                            )
                                                        }
                                                        confirmLabel="Sí, cancelar"
                                                        destructive
                                                        variant="ghost"
                                                        size="sm"
                                                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/10"
                                                    >
                                                        Cancelar
                                                    </ConfirmAction>
                                                )}
                                            </ReservationTicket>
                                        ))}
                                    </div>
                                )}
                            </section>
                        )}

                        {/* Historial */}
                        {past.length > 0 && (
                            <section>
                                <SectionTitle>
                                    <span className="flex items-center gap-2 text-lg">
                                        <History className="text-muted-foreground size-5" /> Historial
                                    </span>
                                </SectionTitle>
                                <div className="bg-card divide-y overflow-hidden rounded-2xl border">
                                    {past.map((r) => (
                                        <div key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                                            <div className="tabular text-muted-foreground w-16 shrink-0">
                                                {dateLabel(r.date, { day: 'numeric', month: 'short' })}
                                            </div>
                                            <div className="min-w-0 flex-1 truncate">
                                                <span className="font-medium">{r.court}</span>
                                                <span className="text-muted-foreground">
                                                    {' '}
                                                    · {r.start}–{r.end}
                                                </span>
                                            </div>
                                            <EnumBadge value={r.status} />
                                            <span className="tabular w-20 text-right font-semibold">{clp(r.total)}</span>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                    </div>

                    {/* Torneos */}
                    <section className="lg:col-span-2">
                        <SectionTitle
                            action={
                                <Link
                                    href={route('club.tournaments')}
                                    className="text-club flex items-center gap-1 text-sm font-semibold hover:underline"
                                >
                                    Torneos <ArrowRight className="size-4" />
                                </Link>
                            }
                        >
                            <span className="flex items-center gap-2 text-lg">
                                <Trophy className="text-club size-5" /> Mis inscripciones
                            </span>
                        </SectionTitle>
                        {registrations.length === 0 ? (
                            <EmptyState icon={Trophy} title="Aún no te inscribes en torneos" />
                        ) : (
                            <div className="space-y-2.5">
                                {registrations.map((r) => (
                                    <Link
                                        key={r.id}
                                        href={route('club.tournaments.show', { tournament: r.tournament_slug })}
                                        className="group bg-card hover:border-club/40 block rounded-2xl border p-4 shadow-xs transition hover:shadow-md"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="truncate font-bold">{r.tournament}</div>
                                                <div className="text-muted-foreground text-xs">{r.category}</div>
                                            </div>
                                            <EnumBadge value={r.status} />
                                        </div>
                                        <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                                            <span className="text-muted-foreground flex min-w-0 items-center gap-1.5">
                                                <Users className="size-3.5 shrink-0" />
                                                <span className="truncate">{r.full_name || r.name}</span>
                                            </span>
                                            {r.balance > 0 ? (
                                                <span className="shrink-0 text-xs font-semibold text-amber-600">Debe {clp(r.balance)}</span>
                                            ) : (
                                                <ArrowRight className="text-muted-foreground size-4 shrink-0 transition group-hover:translate-x-0.5" />
                                            )}
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        )}
                    </section>
                </div>

                {coach && <CoachSection coach={coach} />}
            </div>
        </ClubLayout>
    );
}

function CardField({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0">
            <div className="text-[10px] font-bold tracking-widest text-white/60 uppercase">{label}</div>
            <div className="font-display truncate text-base font-bold sm:text-lg">{value}</div>
        </div>
    );
}

function ReservationTicket({ r, children }: { r: Reservation; children?: React.ReactNode }) {
    const d = new Date(r.date + 'T12:00:00');
    return (
        <div className="bg-card flex overflow-hidden rounded-2xl border shadow-xs">
            <div className="bg-court dark:bg-primary/20 flex w-20 shrink-0 flex-col items-center justify-center py-3 text-white">
                <span className="text-[10px] font-bold tracking-wider text-white/60 uppercase">
                    {new Intl.DateTimeFormat('es-CL', { weekday: 'short' }).format(d).replace('.', '')}
                </span>
                <span className="tabular font-display text-3xl leading-none font-extrabold">{d.getDate()}</span>
                <span className="text-ball text-[11px] font-semibold capitalize">
                    {new Intl.DateTimeFormat('es-CL', { month: 'short' }).format(d).replace('.', '')}
                </span>
            </div>
            <div className="relative flex min-w-0 flex-1 flex-col justify-center gap-1 border-l-2 border-dashed px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="tabular font-display text-xl font-extrabold">
                        {r.start}
                        <span className="text-muted-foreground text-sm font-semibold"> – {r.end}</span>
                    </div>
                    <EnumBadge value={r.status} />
                </div>
                <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                    <span className="flex items-center gap-1">
                        <MapPin className="size-3.5" /> {r.court}
                    </span>
                    <span className="flex items-center gap-1">
                        <Clock className="size-3.5" /> {r.minutes} min
                    </span>
                    {r.coach && (
                        <span className="flex items-center gap-1">
                            <GraduationCap className="size-3.5" /> {r.coach.short}
                        </span>
                    )}
                </div>
                <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-sm">
                        <CircleDollarSign className="text-muted-foreground size-3.5" />
                        <span className="tabular font-semibold">{clp(r.total)}</span>
                        {r.balance > 0 ? (
                            <span className="text-xs text-amber-600">· se paga en el club</span>
                        ) : (
                            r.total > 0 && <span className="text-xs text-emerald-600">· pagada</span>
                        )}
                    </span>
                    {children}
                </div>
            </div>
        </div>
    );
}

function CoachSection({ coach }: { coach: NonNullable<Props['coach']> }) {
    return (
        <section className="from-club/[0.06] rounded-3xl border bg-gradient-to-br to-transparent p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-xl font-bold">
                <GraduationCap className="text-club size-6" /> Mis clases
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="bg-card rounded-2xl border p-4">
                    <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Clases este mes</div>
                    <div className="tabular font-display mt-1 text-3xl font-extrabold">{coach.month.classes}</div>
                </div>
                <div className="bg-card rounded-2xl border p-4">
                    <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">A liquidar este mes</div>
                    <div className="tabular font-display text-club mt-1 text-3xl font-extrabold">{clp(coach.month.amount)}</div>
                </div>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <div>
                    <h3 className="text-muted-foreground mb-2 text-sm font-bold tracking-wide uppercase">Agenda</h3>
                    {coach.agenda.length === 0 ? (
                        <p className="text-muted-foreground rounded-2xl border border-dashed p-6 text-center text-sm">No tienes clases agendadas.</p>
                    ) : (
                        <div className="bg-card divide-y overflow-hidden rounded-2xl border">
                            {coach.agenda.map((r) => (
                                <div key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                                    <div className="w-20 shrink-0">
                                        <div className="text-muted-foreground text-xs capitalize">{dateLabel(r.date)}</div>
                                        <div className="tabular font-display font-bold">{r.start}</div>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate font-medium">
                                            {r.participants.length ? r.participants.map((p) => p.name).join(', ') : r.holder}
                                        </div>
                                        <div className="text-muted-foreground text-xs">
                                            {r.court} · {r.minutes} min
                                        </div>
                                    </div>
                                    <EnumBadge value={r.type} />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                <div>
                    <h3 className="text-muted-foreground mb-2 text-sm font-bold tracking-wide uppercase">Liquidaciones</h3>
                    {coach.settlements.length === 0 ? (
                        <p className="text-muted-foreground rounded-2xl border border-dashed p-6 text-center text-sm">Aún no hay liquidaciones.</p>
                    ) : (
                        <div className="bg-card divide-y overflow-hidden rounded-2xl border">
                            {coach.settlements.map((s) => (
                                <div key={s.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                                    <div className="min-w-0 flex-1">
                                        <div className="font-medium">{s.period}</div>
                                        <div className="text-muted-foreground text-xs">
                                            {s.classes} clases · {s.hours} h{s.paid_at ? ` · pagada el ${s.paid_at}` : ''}
                                        </div>
                                    </div>
                                    <span
                                        className={cn(
                                            'rounded-full px-2 py-0.5 text-xs font-semibold',
                                            s.paid_at
                                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                                                : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
                                        )}
                                    >
                                        {s.status}
                                    </span>
                                    <span className="tabular w-24 text-right font-bold">{clp(s.total)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
