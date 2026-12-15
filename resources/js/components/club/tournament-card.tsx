import { EnumBadge, LiveBadge } from '@/components/padel/enum-badge';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { Link } from '@inertiajs/react';
import { ArrowRight, CalendarDays, MapPin, Medal, Trophy } from 'lucide-react';

export type TournamentCardData = Tournament & {
    categories: (string | { name: string; format: string })[];
    /** Torneo que este club organiza en un club externo: se abre en la página de ese club. */
    external?: { url: string; venue: string } | null;
};

/** Tarjeta de torneo para la portada y el listado. */
export function TournamentCard({ tournament: t, className }: { tournament: TournamentCardData; className?: string }) {
    const live = t.status.value === 'in_progress';
    const finished = t.status.value === 'finished';
    const cats = t.categories.map((c) => (typeof c === 'string' ? c : c.name));

    const cardClass = cn(
        'group bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs transition hover:-translate-y-0.5 hover:shadow-lg',
        className,
    );
    const Wrapper = ({ children }: { children: React.ReactNode }) =>
        t.external ? (
            <a href={t.external.url} className={cardClass}>
                {children}
            </a>
        ) : (
            <Link href={route('club.tournaments.show', { tournament: t.slug })} className={cardClass}>
                {children}
            </Link>
        );

    return (
        <Wrapper>
            <div className="bg-court-pattern relative h-32 overflow-hidden">
                {t.cover && (
                    <img src={t.cover} alt="" className="absolute inset-0 size-full object-cover opacity-60 transition group-hover:scale-105" />
                )}
                <div className="from-court/90 via-court/30 absolute inset-0 bg-gradient-to-t to-transparent" />
                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                    {live && <LiveBadge label="En juego" />}
                    {t.registration_open && (
                        <span className="bg-ball text-ball-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase">
                            Inscripciones abiertas
                        </span>
                    )}
                    {!live && !t.registration_open && <EnumBadge value={t.status} className="bg-white/90 dark:bg-white/10" />}
                </div>
                <div className="absolute right-3 bottom-3 flex size-10 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/20 backdrop-blur">
                    {finished ? <Medal className="size-5" /> : <Trophy className="size-5" />}
                </div>
                <div className="absolute bottom-3 left-3 text-[11px] font-semibold tracking-wider text-white/70 uppercase">{t.type.label}</div>
            </div>
            <div className="flex flex-1 flex-col p-4">
                <h3 className="font-display text-lg leading-tight font-bold">{t.name}</h3>
                <div className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-sm">
                    <CalendarDays className="size-4" /> {t.date_range}
                </div>
                {t.external && (
                    <div className="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm">
                        <MapPin className="size-4" /> En {t.external.venue}
                    </div>
                )}
                {cats.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                        {cats.slice(0, 6).map((c, i) => (
                            <span key={i} className="bg-muted text-muted-foreground rounded-md px-2 py-0.5 text-xs font-semibold">
                                {c}
                            </span>
                        ))}
                        {cats.length > 6 && <span className="text-muted-foreground px-1 text-xs">+{cats.length - 6}</span>}
                    </div>
                )}
                <div className="text-club mt-auto flex items-center gap-1 pt-4 text-sm font-semibold">
                    {live ? 'Ver resultados en vivo' : t.registration_open ? 'Ver e inscribirme' : finished ? 'Ver resultados' : 'Ver torneo'}
                    <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
                </div>
            </div>
        </Wrapper>
    );
}
