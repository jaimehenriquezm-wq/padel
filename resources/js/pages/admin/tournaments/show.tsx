import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge, LiveBadge } from '@/components/padel/enum-badge';
import { InterclubGrid, InterclubStandings, type InterclubMatch } from '@/components/padel/interclub';
import { MatchCard } from '@/components/padel/match-card';
import { CategoryFormDialog } from '@/components/tournament-admin/category-form-dialog';
import { DrawPanel } from '@/components/tournament-admin/draw-panel';
import { InterclubPanel, ResultDialog as InterclubResultDialog, InterclubTeams } from '@/components/tournament-admin/interclub-panel';
import { PaymentsDialog } from '@/components/tournament-admin/payments-dialog';
import { RegistrantsDialog } from '@/components/tournament-admin/registrants-dialog';
import { RegistrationsPanel } from '@/components/tournament-admin/registrations-panel';
import { ResultDialog } from '@/components/tournament-admin/result-dialog';
import { ScheduleDialog } from '@/components/tournament-admin/schedule-dialog';
import { ScheduleSummaryCard } from '@/components/tournament-admin/schedule-summary';
import { ShareDialog } from '@/components/tournament-admin/share-dialog';
import { TournamentFormDialog } from '@/components/tournament-admin/tournament-form-dialog';
import { ACTIVE_REG, type CategoryData, type ShowProps } from '@/components/tournament-admin/types';
import { UnscheduledPanel } from '@/components/tournament-admin/unscheduled-panel';
import { useStickyState } from '@/components/tournament-admin/use-sticky-state';
import { VenueCourtsDialog } from '@/components/tournament-admin/venue-courts-dialog';
import { Button } from '@/components/ui/button';
import AdminLayout from '@/layouts/admin-layout';
import { clp, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { Link } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarClock,
    CalendarDays,
    Copy,
    ExternalLink,
    Eye,
    EyeOff,
    Flag,
    GitBranch,
    Layers,
    ListChecks,
    MapPin,
    Pencil,
    Plus,
    RefreshCw,
    Settings2,
    Share2,
    Shuffle,
    Swords,
    Trash2,
    Trophy,
    Tv,
    Users,
    Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';

type SubTab = 'inscritos' | 'cuadro' | 'partidos';

export default function TournamentShow(props: ShowProps) {
    const { tournament: t, categories, courts, formats, genders, types, statuses, methods, public_url, tv_url, products = [] } = props;
    const [editing, setEditing] = useState(false);
    const [scheduling, setScheduling] = useState(false);
    const [venueCourts, setVenueCourts] = useState(false);
    const [payments, setPayments] = useState(false);
    const [registrants, setRegistrants] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [addingCat, setAddingCat] = useState(false);
    const [editingCat, setEditingCat] = useState<CategoryData | null>(null);
    const [selected, setSelected] = useState<number | null>(null);
    const [icMatch, setIcMatch] = useState<InterclubMatch | null>(null);
    const [catId, setCatId] = useStickyState<number | null>(`padelea.t${t.id}.cat`, categories[0]?.id ?? null);
    const [subTabs, setSubTabs] = useStickyState<Record<string, SubTab>>(`padelea.t${t.id}.sub`, {});

    const current = categories.find((c) => c.id === catId) ?? categories[0] ?? null;
    const sub: SubTab = (current && subTabs[current.id]) || (current?.has_draw ? 'cuadro' : 'inscritos');
    const setSub = (v: SubTab) => current && setSubTabs({ ...subTabs, [current.id]: v });

    // Categorías con inscritos y sin cuadro todavía: las que «Sortear todas» sortea.
    const pendingDraw = categories.filter((c) => c.matches.length === 0 && c.registrations.some((r) => ACTIVE_REG.includes(r.status.value)));
    const allMatches = useMemo(() => categories.flatMap((c) => c.matches.filter((m) => m.status.value !== 'bye')), [categories]);
    const played = allMatches.filter((m) => m.done).length;
    const liveCount = allMatches.filter((m) => m.status.value === 'in_play').length;
    const progress = allMatches.length ? Math.round((played / allMatches.length) * 100) : 0;
    const activeRegs = categories.flatMap((c) => c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)));
    const collected = categories.flatMap((c) => c.registrations).reduce((s, r) => s + r.paid, 0);
    const owed = activeRegs.reduce((s, r) => s + Math.max(r.balance, 0), 0);
    const finished = ['finished', 'cancelled'].includes(t.status.value);
    // Interclub: el cuadro lo arma el club organizador; aquí sólo nómina, pagos y consumos.
    const interclub = t.type.value === 'interclub';

    // El partido abierto se toma siempre de las props vigentes, para ver el marcador actualizado.
    const selMatch = selected ? (allMatches.find((m) => m.id === selected) ?? null) : null;
    const selCategory = selMatch ? (categories.find((c) => c.matches.some((m) => m.id === selMatch.id)) ?? null) : null;
    const openMatch = (m: Match) => setSelected(m.id);

    return (
        <AdminLayout title={t.name} wide>
            <div className="mx-auto max-w-[1600px]">
                <Link
                    href={route('admin.tournaments.index')}
                    className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-sm font-medium"
                >
                    <ArrowLeft className="size-4" /> Torneos
                </Link>

                {/* Cabecera */}
                <div className="bg-court-pattern relative overflow-hidden rounded-3xl p-5 text-white sm:p-7">
                    <Trophy className="pointer-events-none absolute -right-6 -bottom-10 size-56 text-white/[0.04]" />
                    <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <EnumBadge value={t.type} className="bg-white/15 text-white ring-white/25" />
                                <EnumBadge
                                    value={t.status}
                                    className={cn(t.status.value === 'in_progress' && 'bg-ball text-ball-foreground ring-ball')}
                                />
                                {liveCount > 0 && <LiveBadge label={`${liveCount} en vivo`} />}
                                {!t.is_public && (
                                    <span className="rounded-full bg-black/30 px-2 py-0.5 text-xs font-semibold">Oculto al público</span>
                                )}
                            </div>
                            <h1 className="font-display mt-3 text-3xl leading-tight font-extrabold sm:text-4xl">{t.name}</h1>
                            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
                                <span className="flex items-center gap-1.5">
                                    <CalendarDays className="size-4" /> {t.date_range}
                                </span>
                                {t.awards_ranking && (
                                    <span className="flex items-center gap-1.5">
                                        <Trophy className="size-4" /> Suma puntos al ranking
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <HeroButton asLink href={public_url} icon={ExternalLink}>
                                Página pública
                            </HeroButton>
                            {!interclub && (
                                <HeroButton asLink href={tv_url} icon={Tv}>
                                    Pantalla TV
                                </HeroButton>
                            )}
                            <HeroButton icon={Share2} onClick={() => setSharing(true)}>
                                Compartir
                            </HeroButton>
                            <HeroButton icon={Wallet} onClick={() => setPayments(true)}>
                                Pagos
                            </HeroButton>
                            <HeroButton icon={Pencil} onClick={() => setEditing(true)}>
                                Editar
                            </HeroButton>
                            {!finished && !interclub && (
                                <HeroButton icon={MapPin} onClick={() => setVenueCourts(true)}>
                                    Canchas externas
                                </HeroButton>
                            )}
                            {!finished && !interclub && pendingDraw.length > 0 && (
                                <ConfirmAction
                                    title="Sortear todas las categorías"
                                    description={
                                        <>
                                            Se sortean de una vez las categorías que aún no tienen cuadro:{' '}
                                            <strong>{pendingDraw.map((c) => c.name).join(', ')}</strong>. Después de sortear, en cada categoría ya no
                                            se aceptan más inscripciones. Si una no se puede (pocos inscritos o gente sin pareja), se salta y te
                                            avisamos.
                                        </>
                                    }
                                    href={route('admin.tournaments.draw', { tournament: t.slug })}
                                    confirmLabel="Sortear todas"
                                    className="border border-white/20 bg-white/10 text-white hover:bg-white/20"
                                >
                                    <Shuffle /> Sortear todas ({pendingDraw.length})
                                </ConfirmAction>
                            )}
                            {!finished && !interclub && (
                                <Button
                                    onClick={() => setScheduling(true)}
                                    disabled={!allMatches.length}
                                    className="bg-ball text-ball-foreground hover:bg-ball/90 font-semibold"
                                >
                                    <CalendarClock /> Programar partidos
                                </Button>
                            )}
                            {!finished && (
                                <ConfirmAction
                                    title="Finalizar torneo"
                                    description={
                                        interclub
                                            ? 'Se cierra el interclub. Queda en el historial con su nómina, pagos y consumos.'
                                            : t.awards_ranking
                                              ? 'Se cierra el torneo y se asignan los puntos de ranking a cada jugador según la ronda que alcanzó. Todos los partidos deben estar jugados.'
                                              : 'Se cierra el torneo. Todos los partidos deben estar jugados. Este torneo no suma puntos al ranking.'
                                    }
                                    href={route('admin.tournaments.close', { tournament: t.slug })}
                                    confirmLabel={t.awards_ranking ? 'Finalizar y asignar puntos' : 'Finalizar'}
                                    className="border border-white/20 bg-white/10 text-white hover:bg-white/20"
                                >
                                    <Flag /> Finalizar
                                </ConfirmAction>
                            )}
                            {t.status.value === 'finished' && t.awards_ranking && (
                                <ConfirmAction
                                    title="Recalcular puntos de ranking"
                                    description="Vuelve a asignar los puntos de este torneo según los resultados actuales. Úsalo si corregiste un resultado después de finalizarlo."
                                    href={route('admin.tournaments.recalculate', { tournament: t.slug })}
                                    confirmLabel="Recalcular puntos"
                                    className="border border-white/20 bg-white/10 text-white hover:bg-white/20"
                                >
                                    <RefreshCw /> Recalcular puntos
                                </ConfirmAction>
                            )}
                            <ConfirmAction
                                title="Duplicar torneo"
                                description="Se crea una copia en borrador con los mismos datos y categorías, sin inscripciones ni partidos. Después ajustas nombre y fechas."
                                href={route('admin.tournaments.duplicate', { tournament: t.slug })}
                                confirmLabel="Crear copia"
                                className="border border-white/20 bg-white/10 text-white hover:bg-white/20"
                            >
                                <Copy /> Duplicar
                            </ConfirmAction>
                            {t.status.value === 'finished' ? (
                                <ConfirmAction
                                    title={t.is_public ? 'Ocultar del sitio' : 'Mostrar en el sitio'}
                                    description={
                                        t.is_public
                                            ? 'Un torneo finalizado no se elimina: sus resultados y puntos de ranking quedan en el historial de los jugadores. Al ocultarlo deja de aparecer en el sitio del club, pero los puntos se mantienen.'
                                            : 'El torneo vuelve a aparecer en el sitio del club.'
                                    }
                                    href={route('admin.tournaments.visibility', { tournament: t.slug })}
                                    data={{ is_public: !t.is_public }}
                                    confirmLabel={t.is_public ? 'Ocultar' : 'Mostrar'}
                                    className="border border-white/20 bg-white/10 text-white hover:bg-white/20"
                                >
                                    {t.is_public ? <EyeOff /> : <Eye />} {t.is_public ? 'Ocultar del sitio' : 'Mostrar en el sitio'}
                                </ConfirmAction>
                            ) : (
                                <ConfirmAction
                                    title={`¿Eliminar «${t.name}»?`}
                                    description="Se borran sus categorías, inscripciones, cuadros, partidos, horarios y puntos de ranking. Esto no se puede deshacer. Si el torneo tiene pagos recibidos, primero hay que reembolsarlos."
                                    href={route('admin.tournaments.destroy', { tournament: t.slug })}
                                    method="delete"
                                    destructive
                                    confirmLabel="Sí, eliminar el torneo"
                                    className="border border-white/20 bg-white/10 text-white hover:bg-rose-600"
                                >
                                    <Trash2 /> Eliminar
                                </ConfirmAction>
                            )}
                        </div>
                    </div>

                    {/* Avance */}
                    <div
                        className={cn(
                            'relative mt-6 grid gap-4 border-t border-white/10 pt-5',
                            interclub ? 'sm:grid-cols-3' : 'sm:grid-cols-[1.4fr_1fr_1fr_1fr]',
                        )}
                    >
                        {interclub && props.standings && <InterclubStandings standings={props.standings} dark className="sm:col-span-3" />}
                        <div className={cn(interclub && 'hidden')}>
                            <div className="flex items-baseline justify-between text-xs font-semibold tracking-wide text-white/60 uppercase">
                                <span>Partidos jugados</span>
                                <span className="tabular font-display text-base text-white">
                                    {played}/{allMatches.length}
                                </span>
                            </div>
                            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
                                <div className="bg-ball h-full rounded-full transition-all duration-700" style={{ width: `${progress}%` }} />
                            </div>
                            <div className="mt-1 text-xs text-white/50">
                                {allMatches.length ? `${progress}% del torneo` : 'Sin cuadros sorteados todavía'}
                            </div>
                        </div>
                        <HeroStat icon={Layers} label="Categorías" value={num(categories.length)} />
                        <button type="button" onClick={() => setRegistrants(true)} className="text-left" title="Ver quiénes están inscritos">
                            <HeroStat icon={Users} label="Inscritos" value={num(activeRegs.length)} hint="Ver lista por categoría" />
                        </button>
                        <button type="button" onClick={() => setPayments(true)} className="text-left" title="Ver pagos de inscripciones">
                            <HeroStat
                                icon={Wallet}
                                label="Recaudado"
                                value={clp(collected)}
                                hint={owed > 0 ? `${clp(owed)} por cobrar · ver pagos` : undefined}
                            />
                        </button>
                    </div>
                </div>

                {t.status.value === 'draft' && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                        <span className="min-w-0 flex-1">
                            <strong>Este torneo está en borrador.</strong> Los jugadores no lo ven ni pueden inscribirse
                            {!interclub &&
                                categories.some((c) => c.price === 0) &&
                                `. Antes de publicar, revisa el valor: ${categories
                                    .filter((c) => c.price === 0)
                                    .map((c) => c.name)
                                    .join(', ')} ${categories.filter((c) => c.price === 0).length === 1 ? 'está' : 'están'} sin costo`}
                            . Para publicarlo, cambia el estado a «Inscripciones abiertas».
                        </span>
                        <Button size="sm" onClick={() => setEditing(true)}>
                            Cambiar estado
                        </Button>
                    </div>
                )}
                {interclub && <InterclubTeams tournament={t} teams={props.interclub_teams ?? []} />}
                {interclub && (props.interclub_matches ?? []).length > 0 && (
                    <details className="bg-card mt-4 rounded-2xl border p-4 shadow-xs" open>
                        <summary className="cursor-pointer font-bold">Fixture por horario y cancha</summary>
                        <p className="text-muted-foreground mt-1 mb-3 text-sm">Toca un partido para anotar su resultado.</p>
                        <InterclubGrid
                            matches={props.interclub_matches ?? []}
                            teams={props.interclub_teams ?? []}
                            categories={categories}
                            onMatch={setIcMatch}
                        />
                    </details>
                )}
                {icMatch && (
                    <InterclubResultDialog key={icMatch.id} match={icMatch} teams={props.interclub_teams ?? []} onClose={() => setIcMatch(null)} />
                )}

                {!interclub && props.schedule_summary && (
                    <ScheduleSummaryCard
                        summary={props.schedule_summary}
                        groupsUntil={props.schedule_options?.groups_until}
                        sheetUrl={route('admin.tournaments.schedule.sheet', { tournament: t.slug })}
                        onSchedule={() => setScheduling(true)}
                    />
                )}
                {!finished && !interclub && <UnscheduledPanel categories={categories} report={props.schedule_report ?? null} onMatch={openMatch} />}

                {/* Categorías */}
                {categories.length === 0 ? (
                    <EmptyState
                        className="mt-6"
                        icon={Layers}
                        title="Agrega la primera categoría"
                        description="Cada categoría tiene su formato, cupos y valor. Luego inscribes parejas y sorteas."
                        action={
                            <Button onClick={() => setAddingCat(true)}>
                                <Plus /> Agregar categoría
                            </Button>
                        }
                    />
                ) : (
                    <>
                        <div className="mt-6 flex items-center gap-2">
                            <div className="scrollbar-none -mx-1 flex flex-1 gap-2 overflow-x-auto px-1 py-1">
                                {categories.map((c) => {
                                    const on = c.id === current?.id;
                                    const live = c.matches.some((m) => m.status.value === 'in_play');
                                    const count = c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).length;
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => setCatId(c.id)}
                                            className={cn(
                                                'flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-left transition',
                                                on
                                                    ? 'border-primary bg-primary text-primary-foreground shadow-primary/20 shadow-md'
                                                    : 'bg-card hover:border-primary/40',
                                            )}
                                        >
                                            {live && <span className="live-dot relative inline-block size-2 rounded-full bg-rose-500" />}
                                            <span>
                                                <span className="block text-sm leading-tight font-bold">{c.name}</span>
                                                <span
                                                    className={cn('block text-[11px]', on ? 'text-primary-foreground/70' : 'text-muted-foreground')}
                                                >
                                                    {c.gender.label} · {c.capacity ? `${count}/${c.capacity}` : count}
                                                </span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                            <Button variant="outline" onClick={() => setAddingCat(true)} className="shrink-0">
                                <Plus /> <span className="hidden sm:inline">Agregar categoría</span>
                            </Button>
                        </div>

                        {current && (
                            <CategorySection
                                key={current.id}
                                category={current}
                                sub={sub}
                                setSub={setSub}
                                onEdit={() => setEditingCat(current)}
                                onMatch={openMatch}
                                methods={methods}
                                restrictions={props.restriction_report}
                                interclub={
                                    interclub
                                        ? {
                                              tournament: t,
                                              matches: props.interclub_matches ?? [],
                                              teams: props.interclub_teams ?? [],
                                              pairs: props.interclub_pairs ?? [],
                                          }
                                        : undefined
                                }
                            />
                        )}
                    </>
                )}
            </div>

            <TournamentFormDialog
                key={`edit-${t.id}-${editing}`}
                open={editing}
                onOpenChange={setEditing}
                tournament={t}
                types={types}
                statuses={statuses}
            />
            <CategoryFormDialog
                key={`new-${addingCat}`}
                open={addingCat}
                onOpenChange={setAddingCat}
                tournament={t}
                formats={formats}
                genders={genders}
            />
            {editingCat && (
                <CategoryFormDialog
                    key={`cat-${editingCat.id}`}
                    open
                    onOpenChange={(v) => !v && setEditingCat(null)}
                    tournament={t}
                    category={editingCat}
                    formats={formats}
                    genders={genders}
                />
            )}
            {scheduling && props.schedule_options && (
                <ScheduleDialog
                    open
                    onOpenChange={setScheduling}
                    tournament={t}
                    courts={courts}
                    categories={categories}
                    options={props.schedule_options}
                    onManageCourts={() => setVenueCourts(true)}
                />
            )}
            <RegistrantsDialog
                open={registrants}
                onOpenChange={setRegistrants}
                tournament={t}
                categories={categories}
                playerCategories={props.player_categories ?? {}}
            />
            <PaymentsDialog open={payments} onOpenChange={setPayments} tournament={t} categories={categories} methods={methods} products={products} />
            <ShareDialog open={sharing} onOpenChange={setSharing} tournament={t} url={public_url} />
            <VenueCourtsDialog open={venueCourts} onOpenChange={setVenueCourts} tournament={t} courts={props.venue_courts ?? []} />
            <ResultDialog match={selMatch} category={selCategory} courts={courts} onClose={() => setSelected(null)} />
        </AdminLayout>
    );
}

function HeroButton({
    children,
    icon: Icon,
    onClick,
    asLink,
    href,
}: {
    children: React.ReactNode;
    icon: typeof Tv;
    onClick?: () => void;
    asLink?: boolean;
    href?: string;
}) {
    const cls = 'border border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white';
    if (asLink)
        return (
            <Button asChild variant="ghost" className={cls}>
                <a href={href} target="_blank" rel="noreferrer">
                    <Icon /> {children}
                </a>
            </Button>
        );
    return (
        <Button variant="ghost" className={cls} onClick={onClick}>
            <Icon /> {children}
        </Button>
    );
}

function HeroStat({ icon: Icon, label, value, hint }: { icon: typeof Tv; label: string; value: string; hint?: string }) {
    return (
        <div className="flex items-center gap-3">
            <div className="text-ball flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
                <Icon className="size-5" />
            </div>
            <div className="min-w-0">
                <div className="text-[11px] font-semibold tracking-wide text-white/60 uppercase">{label}</div>
                <div className="tabular font-display truncate text-xl font-bold">{value}</div>
                {hint && <div className="truncate text-[11px] text-amber-300">{hint}</div>}
            </div>
        </div>
    );
}

function CategorySection({
    category: c,
    sub,
    setSub,
    onEdit,
    onMatch,
    methods,
    interclub,
    restrictions,
}: {
    restrictions?: ShowProps['restriction_report'];
    interclub?: {
        tournament: ShowProps['tournament'];
        matches: NonNullable<ShowProps['interclub_matches']>;
        teams: NonNullable<ShowProps['interclub_teams']>;
        pairs: NonNullable<ShowProps['interclub_pairs']>;
    };
    category: CategoryData;
    sub: SubTab;
    setSub: (v: SubTab) => void;
    onEdit: () => void;
    onMatch: (m: Match) => void;
    methods: ShowProps['methods'];
}) {
    const regCount = c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).length;
    const matches = c.matches.filter((m) => m.status.value !== 'bye');
    const tabs: { key: SubTab; label: string; icon: typeof Users; count?: number }[] = interclub
        ? [
              { key: 'inscritos', label: 'Nómina', icon: Users, count: regCount },
              { key: 'partidos', label: 'Partidos', icon: Swords, count: interclub.matches.filter((m) => m.category_id === c.id).length },
          ]
        : [
              { key: 'inscritos', label: 'Inscritos', icon: Users, count: regCount },
              { key: 'cuadro', label: 'Cuadro', icon: GitBranch },
              { key: 'partidos', label: 'Partidos', icon: Swords, count: matches.length },
          ];
    const mf = c.match_format;
    const rules = c.is_points
        ? mf.mode === 'time'
            ? `Por tiempo: ${mf.minutes ?? 20} min por ronda`
            : `A ${mf.americano_points ?? 24} puntos`
        : `${mf.sets === 1 ? 'Un set' : 'Mejor de 3'} a ${mf.games_per_set}${mf.golden_point ? ' · punto de oro' : ''}${mf.sets === 3 && mf.super_tiebreak ? ` · súper TB a ${mf.tiebreak_points ?? 11}` : ''}`;

    return (
        <div className="bg-card mt-4 rounded-3xl border p-4 shadow-xs sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-extrabold">{c.full_name}</h2>
                        {c.level && <EnumBadge tone="ball">{c.level}</EnumBadge>}
                    </div>
                    <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        {!interclub && (
                            <>
                                <EnumBadge value={c.format} />
                                <span>{rules}</span>
                                <span>·</span>
                            </>
                        )}
                        <span>{c.price > 0 ? `${clp(c.price)} por ${c.is_individual ? 'jugador' : 'pareja'}` : 'Sin costo'}</span>
                        {c.format.value === 'groups_knockout' && (
                            <>
                                <span>·</span>
                                <span>
                                    Grupos de {c.group_size}, clasifican {c.qualifiers_per_group}
                                </span>
                            </>
                        )}
                        {c.has_consolation && <EnumBadge tone="warning">Consolación</EnumBadge>}
                    </div>
                </div>
                <div className="flex shrink-0 gap-2">
                    <Button variant="outline" size="sm" onClick={onEdit}>
                        <Settings2 /> Configurar
                    </Button>
                    <ConfirmAction
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        method="delete"
                        title={`Eliminar ${c.full_name}`}
                        description={
                            c.registrations.some((r) => r.status.value !== 'withdrawn')
                                ? 'Esta categoría tiene inscritos: retíralos antes de eliminarla.'
                                : 'Se elimina la categoría, con sus inscripciones retiradas. Esta acción no se puede deshacer.'
                        }
                        href={route('admin.categories.destroy', { category: c.id })}
                        destructive
                        confirmLabel="Eliminar"
                        aria-label="Eliminar categoría"
                    >
                        <Trash2 />
                    </ConfirmAction>
                </div>
            </div>

            <div className="mt-5 flex gap-1 border-b">
                {tabs.map((tb) => (
                    <button
                        key={tb.key}
                        type="button"
                        onClick={() => setSub(tb.key)}
                        className={cn(
                            '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold transition sm:px-4',
                            sub === tb.key ? 'border-primary text-foreground' : 'text-muted-foreground hover:text-foreground border-transparent',
                        )}
                    >
                        <tb.icon className="size-4" />
                        {tb.label}
                        {tb.count !== undefined && (
                            <span className={cn('tabular rounded-full px-1.5 text-xs', sub === tb.key ? 'bg-ball text-ball-foreground' : 'bg-muted')}>
                                {tb.count}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            <div className="pt-5">
                {sub === 'inscritos' && <RegistrationsPanel category={c} methods={methods} />}
                {sub === 'cuadro' && !interclub && <DrawPanel category={c} onMatch={onMatch} restrictions={restrictions?.[c.id] ?? []} />}
                {sub === 'partidos' && !interclub && <MatchesPanel category={c} onMatch={onMatch} />}
                {sub === 'partidos' && interclub && (
                    <InterclubPanel
                        tournament={interclub.tournament}
                        category={c}
                        matches={interclub.matches}
                        teams={interclub.teams}
                        pairs={interclub.pairs}
                    />
                )}
            </div>
        </div>
    );
}

type MatchFilter = 'pending' | 'live' | 'done' | 'all';

function MatchesPanel({ category, onMatch }: { category: CategoryData; onMatch: (m: Match) => void }) {
    const [filter, setFilter] = useStickyState<MatchFilter>(`padelea.c${category.id}.mf`, 'pending');
    const matches = category.matches;
    const groups: Record<MatchFilter, Match[]> = {
        pending: matches.filter((m) => !m.done && m.status.value !== 'in_play' && m.status.value !== 'bye'),
        live: matches.filter((m) => m.status.value === 'in_play'),
        done: matches.filter((m) => m.done && m.status.value !== 'bye'),
        all: matches,
    };
    const list = [...groups[filter]].sort((a, b) => {
        if (a.scheduled_at && b.scheduled_at) return a.scheduled_at.localeCompare(b.scheduled_at);
        if (a.scheduled_at) return -1;
        if (b.scheduled_at) return 1;
        return 0;
    });
    const labels: Record<MatchFilter, string> = { pending: 'Pendientes', live: 'En juego', done: 'Terminados', all: 'Todos' };

    if (!category.has_draw)
        return <EmptyState icon={Swords} title="Todavía no hay partidos" description="Los partidos aparecen después de sortear el cuadro." />;

    return (
        <div>
            <div className="mb-4 flex flex-wrap gap-2">
                {(Object.keys(labels) as MatchFilter[]).map((k) => (
                    <button
                        key={k}
                        type="button"
                        onClick={() => setFilter(k)}
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                            filter === k
                                ? 'border-court bg-court dark:border-primary dark:bg-primary text-white'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {k === 'live' && groups.live.length > 0 && (
                            <span className="live-dot relative inline-block size-1.5 rounded-full bg-rose-500" />
                        )}
                        {labels[k]}
                        <span className="tabular text-xs opacity-70">{groups[k].length}</span>
                    </button>
                ))}
            </div>
            {list.length === 0 ? (
                <EmptyState
                    icon={ListChecks}
                    title={
                        filter === 'live'
                            ? 'No hay partidos en juego'
                            : filter === 'done'
                              ? 'Aún no hay partidos terminados'
                              : 'No quedan partidos pendientes'
                    }
                />
            ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {list.map((m) => (
                        <MatchCard key={m.id} match={m} onClick={() => onMatch(m)} />
                    ))}
                </div>
            )}
        </div>
    );
}
