import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import AdminLayout, { useCan } from '@/layouts/admin-layout';
import { clp, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SharedData, Tournament } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { ArrowRight, CalendarClock, ClipboardList, Plus, Swords, Trophy, Users, Wallet } from 'lucide-react';

type MatchToday = {
    id: number;
    time: string | null;
    court: string | null;
    tournament: string | null;
    tournament_slug: string | null;
    category: string | null;
    team1: string;
    team2: string;
    status: string;
    finished: boolean;
};

interface Props {
    stats: { active: number; registrations: number; pending_payment: number | null; matches_today: number; players: number };
    tournaments: (Tournament & { registrations: number })[];
    upcoming: Tournament[];
    matches_today: MatchToday[];
}

/** Inicio de un club en modalidad «Solo torneos». */
export default function DashboardTournaments({ stats, tournaments, upcoming, matches_today }: Props) {
    const { auth, club } = usePage<SharedData>().props;
    const can = useCan();
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
    const dateLabel = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

    return (
        <AdminLayout title="Inicio">
            <PageHeader
                eyebrow={dateLabel}
                title={`${greeting}, ${auth.user?.name.split(' ')[0]}`}
                description={`Campeonatos de ${club?.name ?? 'tu club'} en Padelea.`}
                actions={
                    can('tournaments.manage') && (
                        <Button asChild>
                            <Link href={route('admin.tournaments.index')}>
                                <Plus /> Nuevo torneo
                            </Link>
                        </Button>
                    )
                }
            />

            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Torneos activos" value={num(stats.active)} icon={Trophy} tone="ball" />
                <StatCard label="Parejas inscritas" value={num(stats.registrations)} icon={ClipboardList} hint="En los torneos activos" />
                <StatCard label="Partidos hoy" value={num(stats.matches_today)} icon={Swords} />
                {stats.pending_payment !== null ? (
                    <StatCard
                        label="Inscripciones por cobrar"
                        value={clp(stats.pending_payment)}
                        icon={Wallet}
                        tone={stats.pending_payment > 0 ? 'warning' : 'success'}
                        hint={stats.pending_payment > 0 ? 'Se marcan como pagadas en cada torneo' : 'Todo pagado'}
                    />
                ) : (
                    <StatCard label="Jugadores" value={num(stats.players)} icon={Users} />
                )}
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <div className="bg-card rounded-2xl border lg:col-span-2">
                    <div className="flex items-center justify-between border-b px-5 py-4">
                        <h2 className="font-bold">Partidos de hoy</h2>
                    </div>
                    {matches_today.length === 0 ? (
                        <EmptyState icon={CalendarClock} title="No hay partidos programados para hoy" className="m-5" />
                    ) : (
                        <ul className="divide-y">
                            {matches_today.map((m) => (
                                <li key={m.id} className={cn('flex items-center gap-4 px-5 py-3', m.finished && 'opacity-60')}>
                                    <div className="tabular w-14 shrink-0 text-center">
                                        <div className="font-display text-lg leading-none font-bold">{m.time ?? '—'}</div>
                                        <div className="text-muted-foreground truncate text-[11px]">{m.court ?? 'Sin cancha'}</div>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-sm font-medium">
                                            {m.team1} <span className="text-muted-foreground">vs</span> {m.team2}
                                        </div>
                                        <div className="text-muted-foreground truncate text-xs">
                                            {m.tournament} · {m.category}
                                        </div>
                                    </div>
                                    <EnumBadge tone={m.finished ? 'success' : 'gray'}>{m.status}</EnumBadge>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="space-y-6">
                    <div className="bg-card rounded-2xl border p-5">
                        <SectionTitle>Torneos activos</SectionTitle>
                        {tournaments.length === 0 ? (
                            <div className="text-muted-foreground text-sm">
                                No hay torneos en curso.{' '}
                                {can('tournaments.manage') && (
                                    <Link href={route('admin.tournaments.index')} className="text-primary font-semibold hover:underline">
                                        Crea el primero
                                    </Link>
                                )}
                            </div>
                        ) : (
                            <ul className="space-y-3">
                                {tournaments.map((t) => (
                                    <li key={t.id}>
                                        <Link
                                            href={route('admin.tournaments.show', t.slug)}
                                            className="hover:bg-muted -m-2 flex items-center gap-3 rounded-xl p-2"
                                        >
                                            <div className="bg-ball/25 dark:text-ball flex size-9 items-center justify-center rounded-lg text-lime-800">
                                                <Trophy className="size-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-sm font-semibold">{t.name}</div>
                                                <div className="text-muted-foreground text-xs">
                                                    {t.date_range} · {t.registrations} inscritos
                                                </div>
                                            </div>
                                            <EnumBadge value={t.status} />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {upcoming.length > 0 && (
                        <div className="bg-card rounded-2xl border p-5">
                            <SectionTitle>En preparación</SectionTitle>
                            <ul className="space-y-2">
                                {upcoming.map((t) => (
                                    <li key={t.id}>
                                        <Link
                                            href={route('admin.tournaments.show', t.slug)}
                                            className="flex items-center justify-between gap-2 text-sm hover:underline"
                                        >
                                            <span className="truncate font-medium">{t.name}</span>
                                            <span className="text-muted-foreground shrink-0 text-xs">{t.date_range}</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <a
                        href={route('club.tournaments')}
                        className="bg-card hover:bg-muted flex items-center justify-between gap-3 rounded-2xl border p-4 text-sm font-semibold"
                    >
                        Ver los torneos como los ven los jugadores <ArrowRight className="size-4" />
                    </a>
                </div>
            </div>
        </AdminLayout>
    );
}
