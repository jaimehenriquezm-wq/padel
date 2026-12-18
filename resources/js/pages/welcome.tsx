import { ClubLogo, PadeleaMark } from '@/components/padel/club-logo';
import { FlashToaster } from '@/components/padel/flash-toaster';
import { Button } from '@/components/ui/button';
import type { SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    BarChart3,
    CalendarCheck,
    ChevronRight,
    GraduationCap,
    LayoutDashboard,
    LogOut,
    type LucideIcon,
    MapPin,
    Medal,
    Smartphone,
    Star,
    Trophy,
    UserRound,
    Wallet,
} from 'lucide-react';

type ClubCard = { name: string; slug: string; city: string | null; logo: string | null; color: string | null; url: string; founding?: boolean };

const features: { icon: LucideIcon; title: string; text: string; tone: string }[] = [
    {
        icon: CalendarCheck,
        title: 'Reservas en línea',
        text: 'Tus jugadores reservan desde el celular a cualquier hora, o, si prefieres no mostrar tu ocupación, el botón de reserva abre tu WhatsApp. Tú ves la grilla de todas las canchas en una sola pantalla.',
        tone: 'bg-sky-500/15 text-sky-300',
    },
    {
        icon: Trophy,
        title: 'Torneos en vivo',
        text: 'Inscripciones, grupos, llaves automáticas y resultados que se actualizan en vivo, incluso en la TV del club.',
        tone: 'bg-ball/15 text-ball',
    },
    {
        icon: Wallet,
        title: 'Caja y rendiciones',
        text: 'Cada pago queda registrado con quién lo recibió. Cierra la caja y controla el efectivo del personal sin planillas.',
        tone: 'bg-emerald-500/15 text-emerald-300',
    },
    {
        icon: Medal,
        title: 'Ranking del club',
        text: 'Los torneos suman puntos por categoría y el ranking se publica solo en el sitio del club.',
        tone: 'bg-amber-500/15 text-amber-300',
    },
    {
        icon: GraduationCap,
        title: 'Profesores y clases',
        text: 'Agenda de clases, alumnos y liquidaciones calculadas según cómo le pagas a cada profesor.',
        tone: 'bg-violet-500/15 text-violet-300',
    },
    {
        icon: BarChart3,
        title: 'Reportes por cancha',
        text: 'Qué cancha se arrienda más, a qué hora, cuánto deja por hora abierta y cómo vienen los ingresos.',
        tone: 'bg-rose-500/15 text-rose-300',
    },
];

export default function Welcome({ clubs, founding, has_panel }: { clubs: ClubCard[]; founding: ClubCard | null; has_panel: boolean }) {
    const { auth } = usePage<SharedData>().props;

    return (
        <div className="bg-background min-h-screen">
            <Head title="Gestión de clubes de pádel" />

            {/* Portada */}
            <section className="bg-court-pattern relative overflow-hidden text-white">
                <header className="relative z-10 mx-auto flex h-20 max-w-6xl items-center gap-4 px-4">
                    <Link href={route('home')}>
                        <PadeleaMark light className="text-xl" />
                    </Link>
                    <nav className="ml-auto flex items-center gap-2">
                        {auth.user && has_panel ? (
                            // Enlace normal (no Inertia): el panel puede estar en otro subdominio.
                            <Button asChild className="bg-ball text-ball-foreground hover:bg-ball/90 rounded-full font-semibold">
                                <a href={route('dashboard')}>
                                    <LayoutDashboard /> Ir a mi panel
                                </a>
                            </Button>
                        ) : auth.user ? (
                            // Sin club todavía: su cuenta y salir (el panel no tendría adónde llevarlo).
                            <>
                                <Button asChild variant="ghost" className="rounded-full text-white hover:bg-white/10 hover:text-white">
                                    <Link href={route('profile.edit')}>
                                        <UserRound /> Mis datos
                                    </Link>
                                </Button>
                                <Button asChild variant="ghost" className="rounded-full text-white hover:bg-white/10 hover:text-white">
                                    <Link href={route('logout')} method="post" as="button">
                                        <LogOut /> Cerrar sesión
                                    </Link>
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button asChild variant="ghost" className="rounded-full text-white hover:bg-white/10 hover:text-white">
                                    <Link href={route('login')}>Ingresar</Link>
                                </Button>
                                <Button asChild className="text-court hidden rounded-full bg-white font-semibold hover:bg-white/90 sm:inline-flex">
                                    <Link href={route('register')}>Crear cuenta</Link>
                                </Button>
                            </>
                        )}
                    </nav>
                </header>

                <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-20 lg:grid-cols-[1.1fr_1fr] lg:pt-16 lg:pb-28">
                    <div>
                        <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/90 ring-1 ring-white/15">
                            <span className="bg-ball size-1.5 rounded-full" /> Hecho en Chile para clubes de pádel
                        </span>
                        <h1 className="font-display mt-6 text-4xl leading-[1.05] font-extrabold sm:text-5xl lg:text-6xl">
                            La plataforma para gestionar tu <span className="text-ball">club de pádel</span>.
                        </h1>
                        <p className="mt-6 max-w-xl text-lg text-white/70">
                            Reservas, torneos, caja, profesores y reportes en un solo lugar. Tu club con sitio propio, y tú con los números claros
                            cada día.
                        </p>
                        <div className="mt-8 flex flex-wrap gap-3">
                            {auth.user && has_panel ? (
                                <Button asChild size="lg" className="bg-ball text-ball-foreground hover:bg-ball/90 h-12 rounded-full px-6 font-bold">
                                    <a href={route('dashboard')}>
                                        Ir a mi panel <ArrowRight />
                                    </a>
                                </Button>
                            ) : auth.user ? (
                                clubs.length > 0 && (
                                    <Button
                                        asChild
                                        size="lg"
                                        className="bg-ball text-ball-foreground hover:bg-ball/90 h-12 rounded-full px-6 font-bold"
                                    >
                                        <a href="#clubes">
                                            Elige tu club <ArrowRight />
                                        </a>
                                    </Button>
                                )
                            ) : (
                                <Button asChild size="lg" className="bg-ball text-ball-foreground hover:bg-ball/90 h-12 rounded-full px-6 font-bold">
                                    <Link href={route('login')}>
                                        Ingresar <ArrowRight />
                                    </Link>
                                </Button>
                            )}
                            {clubs.length > 0 && !(auth.user && !has_panel) && (
                                <Button
                                    asChild
                                    size="lg"
                                    variant="ghost"
                                    className="h-12 rounded-full px-6 font-semibold text-white ring-1 ring-white/25 hover:bg-white/10 hover:text-white"
                                >
                                    <a href="#clubes">Ver clubes</a>
                                </Button>
                            )}
                        </div>
                        {founding && <FoundingClub club={founding} />}
                    </div>

                    <HeroPreview />
                </div>
            </section>

            {/* Funcionalidades */}
            <section className="bg-court text-white">
                <div className="mx-auto max-w-6xl px-4 py-20">
                    <div className="max-w-2xl">
                        <div className="text-ball text-xs font-bold tracking-widest uppercase">Todo lo que tu club necesita</div>
                        <h2 className="font-display mt-3 text-3xl font-bold sm:text-4xl">Menos planillas, más pádel.</h2>
                        <p className="mt-3 text-white/60">
                            Cada módulo está pensado para el día a día de un club: la recepción, el dueño, los profesores y los jugadores.
                        </p>
                    </div>
                    <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {features.map((f) => (
                            <div
                                key={f.title}
                                className="group rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-white/20 hover:bg-white/[0.06]"
                            >
                                <div className={`flex size-11 items-center justify-center rounded-xl ${f.tone}`}>
                                    <f.icon className="size-5" />
                                </div>
                                <h3 className="mt-5 text-lg font-bold">{f.title}</h3>
                                <p className="mt-2 text-sm leading-relaxed text-white/60">{f.text}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Clubes */}
            {clubs.length > 0 && (
                <section id="clubes" className="mx-auto max-w-6xl scroll-mt-8 px-4 py-20">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <div className="text-primary text-xs font-bold tracking-widest uppercase">Clubes</div>
                            <h2 className="font-display mt-2 text-3xl font-bold">Juega en los clubes que usan Padelea</h2>
                        </div>
                        <p className="text-muted-foreground text-sm">Reserva cancha y sigue sus torneos en línea.</p>
                    </div>
                    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {clubs.map((c) => (
                            <a
                                key={c.slug}
                                href={route('club.home', { club: c.slug })}
                                className="group bg-card relative flex items-center gap-4 overflow-hidden rounded-2xl border p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-lg"
                                style={{ '--club': c.color ?? undefined } as React.CSSProperties}
                            >
                                <span className="bg-club absolute inset-y-0 left-0 w-1" />
                                <ClubLogo name={c.name} logo={c.logo} color={c.color} className="size-14 rounded-2xl" />
                                <div className="min-w-0 flex-1">
                                    {c.founding && (
                                        <span className="bg-ball/25 text-court dark:text-ball mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase">
                                            <Star className="size-3 fill-current" /> Primer club Padelea
                                        </span>
                                    )}
                                    <div className="font-display truncate text-lg font-bold">{c.name}</div>
                                    {c.city && (
                                        <div className="text-muted-foreground mt-0.5 flex items-center gap-1 text-sm">
                                            <MapPin className="size-3.5" /> {c.city}
                                        </div>
                                    )}
                                </div>
                                <ChevronRight className="text-muted-foreground group-hover:text-club size-5 transition-transform group-hover:translate-x-1" />
                            </a>
                        ))}
                    </div>
                </section>
            )}

            {/* Llamado para dueños */}
            <section className="mx-auto max-w-6xl px-4 pb-20">
                <div className="bg-court-pattern relative overflow-hidden rounded-3xl px-6 py-12 text-white sm:px-12">
                    <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                        <div className="max-w-xl">
                            <h2 className="font-display text-2xl font-bold sm:text-3xl">¿Administras un club?</h2>
                            <p className="mt-2 text-white/70">
                                Configuramos tus canchas, tarifas y horarios, y en pocos días tu club recibe reservas en su propio sitio.
                            </p>
                        </div>
                        <div className="flex items-center gap-3 text-sm text-white/80">
                            <Smartphone className="text-ball size-5" /> Funciona en el celular, el computador y la TV del club.
                        </div>
                    </div>
                </div>
            </section>

            <footer className="border-t">
                <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm sm:flex-row">
                    <PadeleaMark className="text-base [&_svg]:size-5" />
                    <span>© {new Date().getFullYear()} Padelea · Gestión de clubes de pádel</span>
                </div>
            </footer>
            <FlashToaster />
        </div>
    );
}

/** Vista previa ilustrativa del panel (sin datos reales). */
function HeroPreview() {
    const courts = [
        { name: 'Cancha 1', value: 92 },
        { name: 'Cancha 2', value: 78 },
        { name: 'Cancha 3', value: 64 },
        { name: 'Cancha 4', value: 51 },
    ];
    return (
        <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden>
            <div className="bg-ball/10 absolute -inset-6 rounded-[2rem] blur-3xl" />
            <div className="relative rounded-3xl border border-white/15 bg-white/[0.07] p-5 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between">
                    <div>
                        <div className="text-[11px] font-semibold tracking-wider text-white/50 uppercase">Ocupación · esta semana</div>
                        <div className="font-display mt-1 text-3xl font-bold">71%</div>
                    </div>
                    <span className="bg-ball text-ball-foreground rounded-full px-2.5 py-1 text-xs font-bold">+8 pts</span>
                </div>
                <ul className="mt-5 space-y-3">
                    {courts.map((c, i) => (
                        <li key={c.name}>
                            <div className="flex justify-between text-xs text-white/70">
                                <span className="font-semibold text-white">{c.name}</span>
                                <span>{c.value}%</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
                                <div
                                    className={i === 0 ? 'bg-ball h-full rounded-full' : 'h-full rounded-full bg-sky-400/80'}
                                    style={{ width: `${c.value}%` }}
                                />
                            </div>
                        </li>
                    ))}
                </ul>
            </div>

            <div className="bg-court/90 relative mt-4 ml-auto w-[85%] rounded-2xl border border-white/15 p-4 shadow-2xl backdrop-blur-md sm:-mt-6 sm:mr-[-1.5rem]">
                <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-white/60 uppercase">
                    <span className="live-dot relative inline-block size-1.5 rounded-full bg-rose-500 text-rose-500" /> Final · en vivo
                </div>
                {[
                    { team: 'Rojas / Muñoz', score: [6, 4, 5], win: true },
                    { team: 'Soto / Pérez', score: [3, 6, 4], win: false },
                ].map((t) => (
                    <div key={t.team} className="mt-2 flex items-center gap-2">
                        <span className={t.win ? 'flex-1 truncate text-sm font-bold' : 'flex-1 truncate text-sm text-white/70'}>{t.team}</span>
                        {t.score.map((s, i) => (
                            <span
                                key={i}
                                className={
                                    t.win && i !== 1
                                        ? 'bg-ball text-ball-foreground flex size-6 items-center justify-center rounded font-mono text-xs font-bold'
                                        : 'flex size-6 items-center justify-center rounded bg-white/10 font-mono text-xs'
                                }
                            >
                                {s}
                            </span>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}

/** Club fundador: el primero en usar Padelea, siempre visible en la portada. */
function FoundingClub({ club }: { club: ClubCard }) {
    return (
        <a
            href={club.url}
            className="group hover:ring-ball/50 mt-10 flex max-w-xl items-center gap-4 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/15 transition hover:bg-white/10"
        >
            <ClubLogo name={club.name} logo={club.logo} color={club.color} className="size-14 shrink-0 rounded-2xl bg-white" />
            <div className="min-w-0 flex-1">
                <div className="text-ball flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase">
                    <Star className="size-3.5 fill-current" /> Nuestro primer club
                </div>
                <div className="font-display mt-0.5 truncate text-lg font-bold text-white">{club.name}</div>
                <div className="text-sm text-white/60">
                    Fue el primer club en usar Padelea{club.city ? `, en ${club.city}` : ''}. Conoce el club y sus torneos.
                </div>
            </div>
            <ChevronRight className="group-hover:text-ball size-5 shrink-0 text-white/50 transition-transform group-hover:translate-x-1" />
        </a>
    );
}
