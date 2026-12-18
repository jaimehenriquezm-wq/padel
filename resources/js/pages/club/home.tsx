import { matchHref, useAutoRefresh, WhatsAppIcon } from '@/components/club/live';
import { TournamentCard, type TournamentCardData } from '@/components/club/tournament-card';
import { LiveBadge } from '@/components/padel/enum-badge';
import { MatchCard } from '@/components/padel/match-card';
import { SectionTitle } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import ClubLayout from '@/layouts/club-layout';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Match, RankingRow, SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    CalendarCheck,
    ChevronDown,
    Clock,
    ExternalLink,
    Instagram,
    LayoutGrid,
    MapPin,
    Navigation,
    Phone,
    ScrollText,
    Sun,
    Trophy,
} from 'lucide-react';

interface Props {
    courts: { id: number; name: string; summary: string }[];
    hours: { label: string; closed: boolean; hours: string | null }[];
    from_price: number | null;
    tournaments: TournamentCardData[];
    live: (Match & { tournament: string; tournament_slug: string; category: string })[];
    top_ranking: RankingRow[];
    regulations: string | null;
}

export default function ClubHome({ courts, hours, from_price, tournaments, live, top_ranking, regulations }: Props) {
    const { club } = usePage<SharedData>().props;
    useAutoRefresh(['live'], 30000, live.length > 0);
    if (!club) return null;
    const tournamentsOnly = club.edition === 'tournaments';
    const todayIdx = (new Date().getDay() + 6) % 7;
    // Un club «Solo torneos» no publica su horario de reservas.
    const today = tournamentsOnly ? undefined : hours[todayIdx];

    const hero = (
        <section className="bg-court-pattern relative overflow-hidden text-white">
            {club.cover && <img src={club.cover} alt="" className="absolute inset-0 size-full object-cover opacity-25" />}
            <div className="to-court/60 absolute inset-0 bg-gradient-to-b from-transparent via-transparent" />
            <div className="relative mx-auto max-w-6xl px-4 pt-12 pb-14 sm:pt-20 sm:pb-20">
                <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
                    <div className="max-w-2xl">
                        {club.logo && (
                            <div className="mb-6 inline-flex rounded-2xl bg-white p-3 shadow-xl shadow-black/20">
                                <img src={club.logo} alt={club.name} className="h-14 w-auto max-w-[200px] object-contain sm:h-16" />
                            </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white/70">
                            {(club.commune || club.city) && (
                                <span className="inline-flex items-center gap-1">
                                    <MapPin className="size-4" /> {club.commune ?? club.city}
                                </span>
                            )}
                            {today && (
                                <span className="inline-flex items-center gap-1">
                                    <Clock className="size-4" /> {today.closed ? 'Hoy cerrado' : `Hoy ${today.hours}`}
                                </span>
                            )}
                        </div>
                        <h1 className="font-display mt-2 text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-6xl">{club.name}</h1>
                        {club.organizer && (
                            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-white/85 ring-1 ring-white/20">
                                <Trophy className="text-ball size-4" /> Campeonatos organizados con {club.organizer.name}
                            </p>
                        )}
                        {club.description && <p className="mt-4 max-w-xl text-base text-white/75 sm:text-lg">{club.description}</p>}
                        <div className="mt-7 flex flex-wrap items-center gap-3">
                            {tournamentsOnly && (
                                <Button
                                    asChild
                                    size="lg"
                                    className="bg-club hover:bg-club/90 h-12 rounded-full px-6 text-base font-bold text-white shadow-lg shadow-black/25"
                                >
                                    <Link href={route('club.tournaments')}>
                                        <Trophy className="size-5" /> Ver torneos
                                    </Link>
                                </Button>
                            )}
                            {club.online_booking && (
                                <Button
                                    asChild
                                    size="lg"
                                    className="bg-club hover:bg-club/90 h-12 rounded-full px-6 text-base font-bold text-white shadow-lg shadow-black/25"
                                >
                                    <Link href={route('club.booking')}>
                                        <CalendarCheck className="size-5" /> Reservar cancha
                                    </Link>
                                </Button>
                            )}
                            {club.whatsapp_url && (
                                <Button
                                    asChild
                                    size="lg"
                                    className="h-12 rounded-full bg-[#25D366] px-6 text-base font-bold text-white hover:bg-[#1ebe5a]"
                                >
                                    <a href={club.whatsapp_url} target="_blank" rel="noreferrer">
                                        <WhatsAppIcon className="size-5" /> {club.booking_by_whatsapp ? 'Reservar por WhatsApp' : 'WhatsApp'}
                                    </a>
                                </Button>
                            )}
                            {from_price && (
                                <span className="inline-flex h-12 items-center rounded-full bg-white/10 px-4 text-sm ring-1 ring-white/20 backdrop-blur">
                                    Desde <strong className="tabular text-ball ml-1.5 text-lg">{clp(from_price)}</strong>
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-96">
                        <HeroStat value={courts.length} label={courts.length === 1 ? 'Cancha' : 'Canchas'} />
                        <HeroStat value={tournaments.length} label="Torneos activos" />
                        <HeroStat value={live.length} label="En juego" highlight={live.length > 0} />
                    </div>
                </div>
            </div>
        </section>
    );

    return (
        <ClubLayout title="Inicio" hero={hero}>
            {live.length > 0 && (
                <section className="-mt-2 mb-10">
                    <div className="mb-3 flex items-center gap-2">
                        <LiveBadge />
                        <h2 className="text-lg font-bold">Partidos en juego</h2>
                    </div>
                    <div className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
                        {live.map((m) => (
                            <div key={m.id} className="w-72 shrink-0 snap-start sm:w-80">
                                <div className="text-muted-foreground mb-1.5 truncate text-xs font-semibold">
                                    {m.tournament} · {m.category}
                                </div>
                                <MatchCard match={m} href={matchHref(m.tournament_slug, m.id)} />
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <section className="mb-12">
                <SectionTitle
                    action={
                        <Link href={route('club.tournaments')} className="text-club flex items-center gap-1 text-sm font-semibold hover:underline">
                            Ver todos <ArrowRight className="size-4" />
                        </Link>
                    }
                >
                    <span className="flex items-center gap-2 text-xl">
                        <Trophy className="text-club size-5" /> Torneos
                    </span>
                </SectionTitle>
                {tournaments.length > 0 ? (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {tournaments.map((t) => (
                            <TournamentCard key={t.id} tournament={t} />
                        ))}
                    </div>
                ) : (
                    <div className="text-muted-foreground rounded-2xl border border-dashed p-8 text-center text-sm">
                        Pronto anunciaremos el próximo torneo. Síguenos para enterarte primero.
                    </div>
                )}
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    <section className="bg-card rounded-2xl border p-5 shadow-xs">
                        <SectionTitle
                            action={
                                club.online_booking ? (
                                    <Link href={route('club.booking')} className="text-club text-sm font-semibold hover:underline">
                                        Ver disponibilidad
                                    </Link>
                                ) : (
                                    club.booking_by_whatsapp &&
                                    club.whatsapp_url && (
                                        <a
                                            href={club.whatsapp_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-club text-sm font-semibold hover:underline"
                                        >
                                            Reservar por WhatsApp
                                        </a>
                                    )
                                )
                            }
                        >
                            <span className="flex items-center gap-2">
                                <LayoutGrid className="text-club size-4" /> Nuestras canchas
                            </span>
                        </SectionTitle>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {courts.map((c, i) => (
                                <div key={c.id} className="bg-muted/50 flex items-center gap-3 rounded-xl p-3">
                                    <div className="bg-club font-display relative flex h-12 w-9 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white shadow-inner">
                                        <span className="absolute inset-x-0 top-1/2 h-px bg-white/50" />
                                        <span className="bg-club relative rounded px-0.5">{i + 1}</span>
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-semibold">{c.name}</div>
                                        <div className="text-muted-foreground truncate text-xs">{c.summary}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    {top_ranking.length > 0 && (
                        <section className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                            <div className="bg-court-pattern flex items-center justify-between gap-2 px-5 py-4 text-white">
                                <h2 className="flex items-center gap-2 font-bold">
                                    <Trophy className="text-ball size-4" /> Ranking del club
                                </h2>
                                <Link
                                    href={route('club.ranking')}
                                    className="flex items-center gap-1 text-sm font-semibold text-white/80 hover:text-white"
                                >
                                    Ver completo <ArrowRight className="size-4" />
                                </Link>
                            </div>
                            <ol className="divide-y">
                                {top_ranking.map((r) => (
                                    <li key={r.user_id} className="flex items-center gap-3 px-5 py-3">
                                        <span
                                            className={cn(
                                                'tabular flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                                                r.position === 1
                                                    ? 'bg-amber-400 text-amber-950'
                                                    : r.position === 2
                                                      ? 'bg-slate-300 text-slate-800'
                                                      : r.position === 3
                                                        ? 'bg-orange-300 text-orange-900'
                                                        : 'bg-muted text-muted-foreground',
                                            )}
                                        >
                                            {r.position}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                                        <span className="tabular font-display font-bold">
                                            {r.points} <span className="text-muted-foreground text-xs font-normal">pts</span>
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    )}

                    {regulations && (
                        <Collapsible className="bg-card rounded-2xl border shadow-xs">
                            <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 p-5 text-left">
                                <span className="flex items-center gap-2 font-bold">
                                    <ScrollText className="text-club size-4" /> Reglamento del club
                                </span>
                                <ChevronDown className="text-muted-foreground size-5 transition group-data-[state=open]:rotate-180" />
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                                <div className="text-muted-foreground border-t px-5 py-4 text-sm leading-relaxed whitespace-pre-line">
                                    {regulations}
                                </div>
                            </CollapsibleContent>
                        </Collapsible>
                    )}
                </div>

                <aside className="space-y-6">
                    {!tournamentsOnly && (
                        <section className="bg-card rounded-2xl border p-5 shadow-xs">
                            <SectionTitle>
                                <span className="flex items-center gap-2">
                                    <Sun className="text-club size-4" /> Horario
                                </span>
                            </SectionTitle>
                            <ul className="space-y-0.5 text-sm">
                                {hours.map((h, i) => (
                                    <li
                                        key={h.label}
                                        className={cn(
                                            'flex items-center justify-between rounded-lg px-3 py-2',
                                            i === todayIdx ? 'bg-club/10 text-club font-semibold' : 'text-muted-foreground',
                                        )}
                                    >
                                        <span className="flex items-center gap-2">
                                            {h.label}
                                            {i === todayIdx && (
                                                <span className="bg-club rounded-full px-1.5 py-px text-[10px] font-bold text-white uppercase">
                                                    Hoy
                                                </span>
                                            )}
                                        </span>
                                        <span className={cn('tabular', i !== todayIdx && 'text-foreground')}>
                                            {h.closed || !h.hours ? 'Cerrado' : h.hours}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <section className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                        <div className="bg-court-pattern relative h-28">
                            <div className="absolute inset-0 flex items-center justify-center">
                                <div className="bg-club flex size-12 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-white/20">
                                    <MapPin className="size-6" />
                                </div>
                            </div>
                        </div>
                        <div className="space-y-3 p-5">
                            <h2 className="font-bold">Cómo llegar</h2>
                            {club.address && (
                                <p className="text-muted-foreground text-sm">
                                    {club.address}
                                    {club.commune ? `, ${club.commune}` : ''}
                                    {club.city && club.city !== club.commune ? `, ${club.city}` : ''}
                                </p>
                            )}
                            <div className="flex flex-wrap gap-2">
                                {club.maps_url && (
                                    <Button asChild size="sm" className="bg-club hover:bg-club/90 rounded-full text-white">
                                        <a href={club.maps_url} target="_blank" rel="noreferrer">
                                            <Navigation /> Abrir en el mapa
                                        </a>
                                    </Button>
                                )}
                                {club.phone && (
                                    <Button asChild size="sm" variant="outline" className="rounded-full">
                                        <a href={`tel:${club.phone}`}>
                                            <Phone /> Llamar
                                        </a>
                                    </Button>
                                )}
                                {club.instagram_url && (
                                    <Button asChild size="sm" variant="outline" className="rounded-full">
                                        <a href={club.instagram_url} target="_blank" rel="noreferrer">
                                            <Instagram /> Instagram <ExternalLink className="size-3 opacity-60" />
                                        </a>
                                    </Button>
                                )}
                            </div>
                        </div>
                    </section>
                </aside>
            </div>
        </ClubLayout>
    );
}

function HeroStat({ value, label, highlight }: { value: number; label: string; highlight?: boolean }) {
    return (
        <div
            className={cn(
                'rounded-2xl bg-white/[0.07] p-3 text-center ring-1 ring-white/15 backdrop-blur sm:p-4',
                highlight && 'bg-rose-500/20 ring-rose-400/50',
            )}
        >
            <div className={cn('tabular font-display text-3xl font-extrabold sm:text-4xl', highlight ? 'text-white' : 'text-ball')}>{value}</div>
            <div className="mt-0.5 text-[11px] leading-tight font-semibold tracking-wide text-white/65 uppercase">{label}</div>
        </div>
    );
}
