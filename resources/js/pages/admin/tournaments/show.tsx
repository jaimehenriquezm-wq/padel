import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge, LiveBadge } from '@/components/padel/enum-badge';
import { Field } from '@/components/padel/field';
import { MatchCard } from '@/components/padel/match-card';
import { CategoryFormDialog } from '@/components/tournament-admin/category-form-dialog';
import { DrawPanel } from '@/components/tournament-admin/draw-panel';
import { RegistrationsPanel } from '@/components/tournament-admin/registrations-panel';
import { ResultDialog } from '@/components/tournament-admin/result-dialog';
import { TournamentFormDialog } from '@/components/tournament-admin/tournament-form-dialog';
import { ACTIVE_REG, type CategoryData, keep, type ShowProps } from '@/components/tournament-admin/types';
import { useStickyState } from '@/components/tournament-admin/use-sticky-state';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import AdminLayout from '@/layouts/admin-layout';
import { clp, num, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Match, Tournament } from '@/types';
import { Link, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarClock,
    CalendarDays,
    ExternalLink,
    Flag,
    GitBranch,
    Layers,
    ListChecks,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    Settings2,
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
    const { tournament: t, categories, courts, formats, genders, types, statuses, methods, public_url, tv_url } = props;
    const [editing, setEditing] = useState(false);
    const [scheduling, setScheduling] = useState(false);
    const [addingCat, setAddingCat] = useState(false);
    const [editingCat, setEditingCat] = useState<CategoryData | null>(null);
    const [selected, setSelected] = useState<number | null>(null);
    const [catId, setCatId] = useStickyState<number | null>(`padelea.t${t.id}.cat`, categories[0]?.id ?? null);
    const [subTabs, setSubTabs] = useStickyState<Record<string, SubTab>>(`padelea.t${t.id}.sub`, {});

    const current = categories.find((c) => c.id === catId) ?? categories[0] ?? null;
    const sub: SubTab = (current && subTabs[current.id]) || (current?.has_draw ? 'cuadro' : 'inscritos');
    const setSub = (v: SubTab) => current && setSubTabs({ ...subTabs, [current.id]: v });

    const allMatches = useMemo(() => categories.flatMap((c) => c.matches.filter((m) => m.status.value !== 'bye')), [categories]);
    const played = allMatches.filter((m) => m.done).length;
    const liveCount = allMatches.filter((m) => m.status.value === 'in_play').length;
    const progress = allMatches.length ? Math.round((played / allMatches.length) * 100) : 0;
    const activeRegs = categories.flatMap((c) => c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)));
    const collected = categories.flatMap((c) => c.registrations).reduce((s, r) => s + r.paid, 0);
    const owed = activeRegs.reduce((s, r) => s + Math.max(r.balance, 0), 0);
    const finished = ['finished', 'cancelled'].includes(t.status.value);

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
                            <HeroButton asLink href={tv_url} icon={Tv}>
                                Pantalla TV
                            </HeroButton>
                            <HeroButton icon={Pencil} onClick={() => setEditing(true)}>
                                Editar
                            </HeroButton>
                            {!finished && (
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
                                        t.awards_ranking
                                            ? 'Se cierra el torneo y se asignan los puntos de ranking a cada jugador según la ronda que alcanzó. Todos los partidos deben estar jugados.'
                                            : 'Se cierra el torneo. Todos los partidos deben estar jugados. Este torneo no suma puntos al ranking.'
                                    }
                                    href={route('admin.tournaments.close', { tournament: t.slug })}
                                    confirmLabel="Finalizar y asignar puntos"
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
                        </div>
                    </div>

                    {/* Avance */}
                    <div className="relative mt-6 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
                        <div>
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
                        <HeroStat icon={Users} label="Inscritos" value={num(activeRegs.length)} />
                        <HeroStat icon={Wallet} label="Recaudado" value={clp(collected)} hint={owed > 0 ? `${clp(owed)} por cobrar` : undefined} />
                    </div>
                </div>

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
                                                    {c.gender.label} · {count}/{c.capacity}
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
            {scheduling && <ScheduleDialog open onOpenChange={setScheduling} tournament={t} courts={courts} categories={categories} />}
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
}: {
    category: CategoryData;
    sub: SubTab;
    setSub: (v: SubTab) => void;
    onEdit: () => void;
    onMatch: (m: Match) => void;
    methods: ShowProps['methods'];
}) {
    const regCount = c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).length;
    const matches = c.matches.filter((m) => m.status.value !== 'bye');
    const tabs: { key: SubTab; label: string; icon: typeof Users; count?: number }[] = [
        { key: 'inscritos', label: 'Inscritos', icon: Users, count: regCount },
        { key: 'cuadro', label: 'Cuadro', icon: GitBranch },
        { key: 'partidos', label: 'Partidos', icon: Swords, count: matches.length },
    ];
    const mf = c.match_format;
    const rules = c.is_points
        ? `A ${mf.americano_points ?? 24} puntos`
        : `${mf.sets === 1 ? 'Un set' : 'Mejor de 3'} a ${mf.games_per_set}${mf.golden_point ? ' · punto de oro' : ''}${mf.sets === 3 && mf.super_tiebreak ? ' · súper TB' : ''}`;

    return (
        <div className="bg-card mt-4 rounded-3xl border p-4 shadow-xs sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-extrabold">{c.full_name}</h2>
                        {c.level && <EnumBadge tone="ball">{c.level}</EnumBadge>}
                    </div>
                    <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <EnumBadge value={c.format} />
                        <span>{rules}</span>
                        <span>·</span>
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
                {sub === 'cuadro' && <DrawPanel category={c} onMatch={onMatch} />}
                {sub === 'partidos' && <MatchesPanel category={c} onMatch={onMatch} />}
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

function ScheduleDialog({
    open,
    onOpenChange,
    tournament,
    courts,
    categories,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    courts: { id: number; name: string }[];
    categories: CategoryData[];
}) {
    const today = todayIso();
    const start =
        tournament.starts_on > today ? tournament.starts_on : tournament.ends_on && tournament.ends_on < today ? tournament.starts_on : today;
    const form = useForm({
        court_ids: courts.map((c) => c.id),
        date: start,
        from: '09:00',
        to: '22:00',
        slot_minutes: 90 as number | '',
        rest_minutes: 0 as number | '',
        category_ids: categories.filter((c) => c.has_draw).map((c) => c.id),
    });
    const { data, setData, errors, processing } = form;
    const toggle = (key: 'court_ids' | 'category_ids', id: number) =>
        setData(key, data[key].includes(id) ? data[key].filter((x) => x !== id) : [...data[key], id]);
    const pending = categories
        .filter((c) => data.category_ids.includes(c.id))
        .reduce((s, c) => s + c.matches.filter((m) => !m.done && !m.scheduled_at && m.status.value !== 'bye').length, 0);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Programar partidos</DialogTitle>
                    <DialogDescription>
                        Asigna cancha y hora a los partidos sin horario, en orden de ronda, sin choques con reservas ni partidos de los mismos
                        jugadores.
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="grid gap-5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(route('admin.tournaments.schedule', { tournament: tournament.slug }), {
                            ...keep,
                            onSuccess: () => onOpenChange(false),
                        });
                    }}
                >
                    <div>
                        <div className="mb-2 text-[13px] font-medium">Canchas</div>
                        <div className="flex flex-wrap gap-2">
                            {courts.map((c) => (
                                <label
                                    key={c.id}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
                                        data.court_ids.includes(c.id) ? 'border-primary bg-primary/5' : 'text-muted-foreground',
                                    )}
                                >
                                    <Checkbox checked={data.court_ids.includes(c.id)} onCheckedChange={() => toggle('court_ids', c.id)} />
                                    {c.name}
                                </label>
                            ))}
                        </div>
                        {errors.court_ids && <p className="text-destructive mt-1 text-sm">{errors.court_ids}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <Field label="Día" error={errors.date} className="col-span-2 sm:col-span-1">
                            <Input type="date" value={data.date} onChange={(e) => setData('date', e.target.value)} />
                        </Field>
                        <Field label="Desde" error={errors.from}>
                            <Input type="time" value={data.from} onChange={(e) => setData('from', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={errors.to}>
                            <Input type="time" value={data.to} onChange={(e) => setData('to', e.target.value)} />
                        </Field>
                        <Field label="Minutos por partido" error={errors.slot_minutes}>
                            <Input
                                type="number"
                                min={15}
                                max={180}
                                step={5}
                                value={data.slot_minutes}
                                onChange={(e) => setData('slot_minutes', e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                            />
                        </Field>
                        <Field
                            label="Descanso entre partidos"
                            error={errors.rest_minutes}
                            className="sm:col-span-2"
                            hint="Minutos mínimos para que una pareja vuelva a jugar."
                        >
                            <Input
                                type="number"
                                min={0}
                                max={180}
                                step={5}
                                value={data.rest_minutes}
                                onChange={(e) => setData('rest_minutes', e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                            />
                        </Field>
                    </div>
                    <div>
                        <div className="mb-2 text-[13px] font-medium">Categorías</div>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {categories.map((c) => (
                                <label
                                    key={c.id}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition',
                                        !c.has_draw && 'opacity-50',
                                    )}
                                >
                                    <Checkbox
                                        checked={data.category_ids.includes(c.id)}
                                        disabled={!c.has_draw}
                                        onCheckedChange={() => toggle('category_ids', c.id)}
                                    />
                                    <span className="flex-1 font-medium">{c.full_name}</span>
                                    {!c.has_draw && <span className="text-muted-foreground text-xs">Sin sorteo</span>}
                                </label>
                            ))}
                        </div>
                    </div>
                    <div className="bg-muted/50 rounded-xl px-3 py-2 text-sm">
                        <strong className="tabular">{pending}</strong> partidos sin horario en las categorías elegidas.
                    </div>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={processing || !data.court_ids.length || !data.category_ids.length}>
                            {processing ? <Loader2 className="animate-spin" /> : <CalendarClock />} Programar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
