import { TournamentCard, type TournamentCardData } from '@/components/club/tournament-card';
import { EmptyState } from '@/components/padel/empty-state';
import { LiveBadge } from '@/components/padel/enum-badge';
import ClubLayout from '@/layouts/club-layout';
import type { SharedData } from '@/types';
import { usePage } from '@inertiajs/react';
import { CalendarClock, MapPin, Medal, Trophy } from 'lucide-react';

interface Props {
    groups: { live: TournamentCardData[]; upcoming: TournamentCardData[]; finished: TournamentCardData[]; elsewhere: TournamentCardData[] };
}

export default function TournamentsIndex({ groups }: Props) {
    const { club } = usePage<SharedData>().props;
    const empty = !groups.live.length && !groups.upcoming.length && !groups.finished.length && !groups.elsewhere.length;

    const hero = (
        <section className="bg-court-pattern text-white">
            <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
                <div className="text-ball text-xs font-bold tracking-[0.2em] uppercase">{club?.name}</div>
                <h1 className="font-display mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">Torneos</h1>
                <p className="mt-2 max-w-lg text-white/70">Sigue los cuadros, resultados y la programación en vivo, o inscríbete en el próximo.</p>
                <div className="mt-6 flex flex-wrap gap-2 text-sm">
                    <Counter n={groups.live.length} label="En juego" />
                    <Counter n={groups.upcoming.length} label="Próximos" />
                    <Counter n={groups.finished.length} label="Finalizados" />
                </div>
            </div>
        </section>
    );

    return (
        <ClubLayout title="Torneos" hero={hero}>
            {empty && (
                <EmptyState icon={Trophy} title="Aún no hay torneos publicados" description="Cuando el club abra inscripciones, aparecerán aquí." />
            )}

            {groups.live.length > 0 && (
                <Section title="En juego" icon={<LiveBadge label="Ahora" />}>
                    {groups.live.map((t) => (
                        <TournamentCard key={t.id} tournament={t} className="ring-2 ring-rose-400/40" />
                    ))}
                </Section>
            )}
            {groups.upcoming.length > 0 && (
                <Section title="Próximos" icon={<CalendarClock className="text-club size-5" />}>
                    {groups.upcoming.map((t) => (
                        <TournamentCard key={t.id} tournament={t} />
                    ))}
                </Section>
            )}
            {groups.elsewhere.length > 0 && (
                <Section title="En otros clubes" icon={<MapPin className="text-club size-5" />}>
                    {groups.elsewhere.map((t) => (
                        <TournamentCard key={t.id} tournament={t} />
                    ))}
                </Section>
            )}
            {groups.finished.length > 0 && (
                <Section title="Finalizados" icon={<Medal className="text-muted-foreground size-5" />}>
                    {groups.finished.map((t) => (
                        <TournamentCard key={t.id} tournament={t} className="opacity-95" />
                    ))}
                </Section>
            )}
        </ClubLayout>
    );
}

function Counter({ n, label }: { n: number; label: string }) {
    return (
        <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/15">
            <strong className="tabular font-display text-ball">{n}</strong>
            <span className="text-white/75">{label}</span>
        </span>
    );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="mb-12 last:mb-0">
            <h2 className="mb-4 flex items-center gap-2.5 text-xl font-bold">
                {icon}
                {title}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
        </section>
    );
}
