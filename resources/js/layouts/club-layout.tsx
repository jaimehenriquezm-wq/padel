import { ClubLogo, PadeleaMark } from '@/components/padel/club-logo';
import { FlashToaster } from '@/components/padel/flash-toaster';
import { VerifyEmailBanner } from '@/components/padel/verify-email-banner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuthLinks } from '@/lib/auth-links';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/react';
import { CalendarCheck, Camera, Instagram, KeyRound, LayoutDashboard, LogOut, Mail, MapPin, Menu, MessageCircle, Phone, User, X } from 'lucide-react';
import { useState } from 'react';

const nav = [
    { title: 'Inicio', route: 'club.home' },
    { title: 'Torneos', route: 'club.tournaments' },
    { title: 'Ranking', route: 'club.ranking' },
    { title: 'Reservar', route: 'club.booking' },
];

function pathOf(url: string) {
    try {
        return new URL(url, window.location.origin).pathname.replace(/\/$/, '');
    } catch {
        return url;
    }
}

/** Sitio público del club, con su color de marca en `--club`. */
export default function ClubLayout({
    title,
    children,
    bare = false,
    hero,
}: {
    title: string;
    children: React.ReactNode;
    bare?: boolean;
    hero?: React.ReactNode;
}) {
    const { club, auth } = usePage<SharedData>().props;
    const authLinks = useAuthLinks();
    const page = usePage();
    const [open, setOpen] = useState(false);
    if (!club) return null;
    const current = pathOf(page.url);
    // «Reservar» solo si el club recibe reservas en línea (un club «Solo torneos» o con la reserva en línea apagada no las tiene).
    const items = club.online_booking ? nav : nav.filter((n) => n.route !== 'club.booking');
    const isActive = (r: string) => {
        const p = pathOf(route(r));
        return r === 'club.home' ? current === p : current.startsWith(p);
    };
    // El panel se muestra a quien tenga algún permiso en el club (perfiles configurables, no roles fijos).
    const isStaff = auth.permissions.length > 0;

    return (
        <div className="bg-background flex min-h-screen flex-col" style={{ '--club': club.color ?? undefined } as React.CSSProperties}>
            <Head title={`${title} · ${club.name}`} />
            {!bare && (
                <header className="bg-background/85 sticky top-0 z-30 border-b backdrop-blur-md">
                    <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
                        <Link href={route('club.home')} className="flex min-w-0 items-center gap-2.5">
                            {club.logo ? (
                                <img src={club.logo} alt={club.name} className="h-10 w-auto max-w-[150px] object-contain" />
                            ) : (
                                <>
                                    <ClubLogo name={club.name} color={club.color} />
                                    <span className="font-display truncate text-lg font-bold">{club.name}</span>
                                </>
                            )}
                        </Link>
                        <nav className="ml-6 hidden items-center gap-1 md:flex">
                            {items.map((n) => (
                                <Link
                                    key={n.route}
                                    href={route(n.route)}
                                    prefetch
                                    className={cn(
                                        'rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors',
                                        isActive(n.route) ? 'bg-club/10 text-club' : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {n.title}
                                </Link>
                            ))}
                        </nav>
                        <div className="ml-auto flex items-center gap-2">
                            {club.online_booking && (
                                <Button
                                    asChild
                                    size="sm"
                                    className="bg-club hover:bg-club/90 hidden rounded-full font-semibold text-white sm:inline-flex"
                                >
                                    <Link href={route('club.booking')}>
                                        <CalendarCheck /> Reservar cancha
                                    </Link>
                                </Button>
                            )}
                            {!club.online_booking && club.booking_by_whatsapp && club.whatsapp_url && (
                                <Button
                                    asChild
                                    size="sm"
                                    className="bg-club hover:bg-club/90 hidden rounded-full font-semibold text-white sm:inline-flex"
                                >
                                    <a href={club.whatsapp_url} target="_blank" rel="noreferrer">
                                        <CalendarCheck /> Reservar cancha
                                    </a>
                                </Button>
                            )}
                            {auth.user ? (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <button className="bg-court ring-club/30 flex size-9 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white ring-2">
                                            {auth.user.photo ? (
                                                <img src={auth.user.photo} alt="" className="size-full object-cover" />
                                            ) : (
                                                initials(auth.user.name)
                                            )}
                                        </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="min-w-52">
                                        <div className="px-2 py-1.5 text-sm font-semibold">{auth.user.name}</div>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem asChild>
                                            <Link href={route('club.account')}>
                                                <User /> Mi cuenta
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem asChild>
                                            <Link href={route('profile.edit')}>
                                                <Camera /> Mi perfil y foto
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem asChild>
                                            <Link href={route('password.edit')}>
                                                <KeyRound /> Cambiar contraseña
                                            </Link>
                                        </DropdownMenuItem>
                                        {isStaff && (
                                            <DropdownMenuItem asChild>
                                                <Link href={route('admin.dashboard')}>
                                                    <LayoutDashboard /> Panel del club
                                                </Link>
                                            </DropdownMenuItem>
                                        )}
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem asChild>
                                            <Link href={route('logout')} method="post" as="button" className="w-full">
                                                <LogOut /> Cerrar sesión
                                            </Link>
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            ) : (
                                <Button asChild variant="ghost" size="sm" className="rounded-full">
                                    <Link href={authLinks.login}>Ingresar</Link>
                                </Button>
                            )}
                            <button className="md:hidden" onClick={() => setOpen(!open)} aria-label="Menú">
                                {open ? <X className="size-6" /> : <Menu className="size-6" />}
                            </button>
                        </div>
                    </div>
                    {open && (
                        <nav className="border-t px-4 py-2 md:hidden">
                            {items.map((n) => (
                                <Link
                                    key={n.route}
                                    href={route(n.route)}
                                    className={cn('block rounded-lg px-3 py-2.5 font-semibold', isActive(n.route) ? 'bg-club/10 text-club' : '')}
                                >
                                    {n.title}
                                </Link>
                            ))}
                        </nav>
                    )}
                </header>
            )}
            {hero}
            {auth.user && auth.user.email_verified === false && <VerifyEmailBanner email={auth.user.email ?? ''} />}
            <main className={cn('flex-1', !bare && 'mx-auto w-full max-w-6xl px-4 py-8')}>{children}</main>
            {!bare && <ClubFooter />}
            <FlashToaster />
        </div>
    );
}

function ClubFooter() {
    const { club } = usePage<SharedData>().props;
    if (!club) return null;
    return (
        <footer className="bg-court mt-12 text-white/70">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
                <div>
                    <div className="font-display text-lg font-bold text-white">{club.name}</div>
                    {club.description && <p className="mt-2 line-clamp-3 text-sm">{club.description}</p>}
                </div>
                <div className="space-y-2 text-sm">
                    {club.address && (
                        <a href={club.maps_url ?? '#'} target="_blank" rel="noreferrer" className="flex items-start gap-2 hover:text-white">
                            <MapPin className="mt-0.5 size-4 shrink-0" />
                            {club.address}
                            {club.city ? `, ${club.city}` : ''}
                        </a>
                    )}
                    {club.phone && (
                        <a href={`tel:${club.phone}`} className="flex items-center gap-2 hover:text-white">
                            <Phone className="size-4" />
                            {club.phone}
                        </a>
                    )}
                    {club.email && (
                        <a href={`mailto:${club.email}`} className="flex items-center gap-2 hover:text-white">
                            <Mail className="size-4" />
                            {club.email}
                        </a>
                    )}
                </div>
                <div className="flex items-start gap-2 sm:justify-end">
                    {club.whatsapp_url && (
                        <a
                            href={club.whatsapp_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex size-10 items-center justify-center rounded-full bg-white/10 hover:bg-[#25D366] hover:text-white"
                            aria-label="WhatsApp"
                        >
                            <MessageCircle className="size-5" />
                        </a>
                    )}
                    {club.instagram_url && (
                        <a
                            href={club.instagram_url}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-court flex size-10 items-center justify-center rounded-full bg-white/10 hover:bg-white"
                            aria-label="Instagram"
                        >
                            <Instagram className="size-5" />
                        </a>
                    )}
                </div>
            </div>
            <div className="border-t border-white/10">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 text-xs">
                    <span>
                        © {new Date().getFullYear()} {club.name}
                    </span>
                    <a href={route('home')} className="flex items-center gap-1.5 opacity-80 hover:opacity-100">
                        Con tecnología de <PadeleaMark light className="text-sm [&_svg]:size-4" />
                    </a>
                </div>
            </div>
        </footer>
    );
}
