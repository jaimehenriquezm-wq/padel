import { ClubLogo, PadeleaMark } from '@/components/padel/club-logo';
import { FlashToaster } from '@/components/padel/flash-toaster';
import type { SharedData } from '@/types';
import { Head, usePage } from '@inertiajs/react';
import { CalendarCheck, ListOrdered, Trophy, Wallet } from 'lucide-react';

/**
 * El enlace a la portada es un <a> normal: con subdominios puede llevar a otro host (padelea.cl),
 * y una visita Inertia entre dominios falla.
 *
 * Pantallas de acceso: panel de marca a la izquierda (Padelea o el club, si viene en `club`)
 * y el formulario a la derecha. En móviles el panel se reduce a una franja superior.
 */
export default function AuthLayout({ children, title, description }: { children: React.ReactNode; title: string; description?: React.ReactNode }) {
    const { club } = usePage<SharedData>().props;
    const homeHref = club ? route('club.home', { club: club.slug }) : route('home');
    // Un club «Solo torneos» no tiene reservas: el panel habla de torneos y ranking.
    const bookings = !club || club.edition === 'full';
    const style = club?.color ? ({ '--club': club.color } as React.CSSProperties) : undefined;

    const brand = club ? (
        <span className="flex items-center gap-3">
            <ClubLogo name={club.name} logo={club.logo} color={club.color} className="size-11 rounded-2xl" />
            <span className="font-display text-xl font-bold text-white">{club.name}</span>
        </span>
    ) : (
        <PadeleaMark light className="text-2xl [&_svg]:size-9" />
    );

    return (
        <div className="bg-background flex min-h-svh" style={style}>
            <Head title={title} />

            {/* Panel de marca */}
            <aside className="bg-court-pattern relative hidden w-[44%] max-w-xl shrink-0 flex-col justify-between overflow-hidden p-10 text-white lg:flex">
                <CourtLines />
                <a href={homeHref} className="relative z-10 w-fit">
                    {brand}
                </a>

                <div className="relative z-10 max-w-md">
                    <h2 className="font-display text-4xl leading-[1.1] font-extrabold xl:text-5xl">
                        {club && bookings ? (
                            <>
                                Tu cancha te <span className="text-ball">espera</span>.
                            </>
                        ) : club ? (
                            <>
                                Tus torneos, <span className="text-ball">en vivo</span>.
                            </>
                        ) : (
                            <>
                                Tu club de pádel, <span className="text-ball">ordenado</span> y en línea.
                            </>
                        )}
                    </h2>
                    <p className="mt-4 text-base text-white/70">
                        {club
                            ? bookings
                                ? 'Reserva en segundos, sigue tus torneos en vivo y revisa tu historial desde un solo lugar.'
                                : 'Inscríbete en los torneos, sigue los partidos en vivo y revisa tu ranking desde un solo lugar.'
                            : 'Reservas, torneos, caja y reportes en una sola plataforma pensada para clubes de Chile.'}
                    </p>
                    <ul className="mt-8 space-y-3 text-sm text-white/85">
                        {bookings ? (
                            <Feature icon={CalendarCheck}>Reservas en línea las 24 horas</Feature>
                        ) : (
                            <Feature icon={ListOrdered}>Ranking del club actualizado</Feature>
                        )}
                        <Feature icon={Trophy}>Torneos con llaves y resultados en vivo</Feature>
                        {!club && <Feature icon={Wallet}>Caja, rendiciones y reportes por cancha</Feature>}
                    </ul>
                </div>

                <div className="relative z-10 flex items-center justify-between text-xs text-white/50">
                    <span>© {new Date().getFullYear()} Padelea</span>
                    {club && (
                        <span className="flex items-center gap-1.5">
                            Con tecnología de <PadeleaMark light className="text-xs [&_svg]:size-4" />
                        </span>
                    )}
                </div>
            </aside>

            {/* Formulario */}
            <main className="flex min-w-0 flex-1 flex-col">
                <div className="bg-court-pattern px-6 py-5 lg:hidden">
                    <a href={homeHref} className="inline-flex">
                        {brand}
                    </a>
                </div>
                <div className="flex flex-1 items-center justify-center px-6 py-10 sm:px-10">
                    <div className="w-full max-w-sm">
                        <div className="mb-8">
                            <h1 className="font-display text-3xl font-bold">{title}</h1>
                            {description && <p className="text-muted-foreground mt-2 text-sm">{description}</p>}
                        </div>
                        {children}
                    </div>
                </div>
            </main>
            <FlashToaster />
        </div>
    );
}

function Feature({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
    return (
        <li className="flex items-center gap-3">
            <span className="text-ball flex size-8 items-center justify-center rounded-lg bg-white/10">
                <Icon className="size-4" />
            </span>
            {children}
        </li>
    );
}

/** Líneas de cancha vistas desde arriba, de fondo. */
function CourtLines() {
    return (
        <svg
            viewBox="0 0 200 400"
            className="pointer-events-none absolute -right-24 -bottom-20 h-[115%] rotate-12 text-white/[0.07]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
        >
            <rect x="10" y="10" width="180" height="380" rx="4" />
            <line x1="10" y1="200" x2="190" y2="200" strokeWidth="3" />
            <line x1="10" y1="70" x2="190" y2="70" />
            <line x1="10" y1="330" x2="190" y2="330" />
            <line x1="100" y1="70" x2="100" y2="330" />
        </svg>
    );
}
