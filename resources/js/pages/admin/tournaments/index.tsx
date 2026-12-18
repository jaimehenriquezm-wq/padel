import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { PageHeader } from '@/components/padel/page-header';
import type { Options } from '@/components/tournament-admin/types';
import { useStickyState } from '@/components/tournament-admin/use-sticky-state';
import { Button } from '@/components/ui/button';
import AdminLayout from '@/layouts/admin-layout';
import { dateLabel, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { Link } from '@inertiajs/react';
import { ArrowUpRight, CalendarDays, EyeOff, Layers, Medal, Plus, Trophy, Users } from 'lucide-react';

type Row = Tournament & { categories_count: number; registrations: number };

const FILTERS = [
    { key: 'live', label: 'En curso', match: (t: Row) => t.status.value === 'in_progress' },
    { key: 'open', label: 'Inscripciones', match: (t: Row) => ['registration', 'draft'].includes(t.status.value) },
    { key: 'interclub', label: 'Interclub', match: (t: Row) => t.type.value === 'interclub' },
    { key: 'done', label: 'Finalizados', match: (t: Row) => ['finished', 'cancelled'].includes(t.status.value) },
    { key: 'all', label: 'Todos', match: () => true },
] as const;

type FilterKey = (typeof FILTERS)[number]['key'];

export default function TournamentsIndex({ tournaments }: { tournaments: Row[]; types?: Options }) {
    const defaultFilter: FilterKey = tournaments.some((t) => t.status.value === 'in_progress') ? 'live' : 'all';
    const [filter, setFilter] = useStickyState<FilterKey>('padelea.tournaments.filter', defaultFilter);
    const active = FILTERS.find((f) => f.key === filter) ?? FILTERS[FILTERS.length - 1];
    const list = tournaments.filter(active.match);

    return (
        <AdminLayout title="Torneos">
            <PageHeader
                eyebrow="Competencias"
                title="Torneos"
                description="Crea torneos, americanos e interclubes; administra inscripciones, pagos, cuadros y resultados en vivo."
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Button asChild size="lg" variant="outline">
                            <Link href={route('admin.tournaments.participation')}>
                                <Medal /> Participación
                            </Link>
                        </Button>
                        <Button asChild size="lg" className="px-5">
                            <Link href={route('admin.tournaments.create')}>
                                <Plus /> Nuevo evento
                            </Link>
                        </Button>
                    </div>
                }
            />

            <div className="scrollbar-none -mx-4 mt-6 flex gap-2 overflow-x-auto px-4">
                {FILTERS.map((f) => {
                    const count = tournaments.filter(f.match).length;
                    const on = f.key === filter;
                    return (
                        <button
                            key={f.key}
                            type="button"
                            onClick={() => setFilter(f.key)}
                            className={cn(
                                'inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition',
                                on
                                    ? 'border-court bg-court dark:border-primary dark:bg-primary text-white shadow-sm'
                                    : 'bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
                            )}
                        >
                            {f.label}
                            <span className={cn('tabular rounded-full px-1.5 text-xs', on ? 'bg-ball text-ball-foreground' : 'bg-muted')}>
                                {count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {list.length === 0 ? (
                <EmptyState
                    className="mt-6"
                    icon={Trophy}
                    title={tournaments.length === 0 ? 'Aún no hay torneos' : 'No hay torneos en esta vista'}
                    description={
                        tournaments.length === 0
                            ? 'Crea el primero: en pocos minutos tendrás inscripciones abiertas y una página pública para compartir.'
                            : 'Prueba con otro filtro.'
                    }
                    action={
                        <Button asChild>
                            <Link href={route('admin.tournaments.create')}>
                                <Plus /> Nuevo torneo
                            </Link>
                        </Button>
                    }
                />
            ) : (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {list.map((t) => (
                        <TournamentCard key={t.id} t={t} />
                    ))}
                </div>
            )}
        </AdminLayout>
    );
}

function TournamentCard({ t }: { t: Row }) {
    const live = t.status.value === 'in_progress';
    return (
        <Link
            href={route('admin.tournaments.show', { tournament: t.slug })}
            prefetch
            className="group bg-card hover:border-primary/40 flex flex-col overflow-hidden rounded-2xl border shadow-xs transition hover:-translate-y-0.5 hover:shadow-lg"
        >
            <div className="bg-court-pattern relative h-28 overflow-hidden px-5 pt-4 text-white">
                {t.cover && <img src={t.cover} alt="" className="absolute inset-0 size-full object-cover opacity-40" />}
                <div className="relative flex items-start justify-between gap-2">
                    <EnumBadge value={t.type} className="bg-white/15 text-white ring-white/25" />
                    <div className="flex items-center gap-1.5">
                        {!t.is_public && (
                            <span
                                className="inline-flex items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold"
                                title="No aparece en el sitio público"
                            >
                                <EyeOff className="size-3" /> Oculto
                            </span>
                        )}
                        <EnumBadge value={t.status} className={cn(live && 'bg-ball text-ball-foreground ring-ball')} />
                    </div>
                </div>
                <Trophy className="group-hover:text-ball/25 absolute -right-3 -bottom-5 size-24 text-white/10 transition group-hover:rotate-6" />
            </div>
            <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg leading-tight font-bold">{t.name}</h3>
                    <ArrowUpRight className="text-muted-foreground group-hover:text-primary size-5 shrink-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <div className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-sm">
                    <CalendarDays className="size-4" />
                    {t.date_range}
                </div>
                {t.registration_open && t.registration_closes_at && (
                    <div className="mt-1 text-xs font-medium text-sky-700 dark:text-sky-300">
                        Inscripciones hasta el{' '}
                        {dateLabel(t.registration_closes_at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                    </div>
                )}
                <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
                    <Mini icon={Layers} label="Categorías" value={num(t.categories_count)} />
                    <Mini icon={Users} label="Inscritos" value={num(t.registrations)} />
                    <Mini icon={Medal} label="Ranking" value={t.awards_ranking ? 'Suma' : 'No'} />
                </div>
            </div>
        </Link>
    );
}

function Mini({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) {
    return (
        <div className="bg-muted/50 rounded-xl px-3 py-2">
            <div className="text-muted-foreground flex items-center gap-1 text-[10px] font-semibold tracking-wide uppercase">
                <Icon className="size-3" />
                {label}
            </div>
            <div className="tabular font-display mt-0.5 text-lg font-bold">{value}</div>
        </div>
    );
}
