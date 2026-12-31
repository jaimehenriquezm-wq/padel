import { ClubLogo } from '@/components/padel/club-logo';
import { FlashToaster } from '@/components/padel/flash-toaster';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger,
} from '@/components/ui/sidebar';
import { UserMenuContent } from '@/components/user-menu-content';
import { initials } from '@/lib/format';
import type { RoleValue, SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/react';
import {
    BarChart3,
    Building2,
    CalendarClock,
    CalendarDays,
    ChevronsUpDown,
    ExternalLink,
    GraduationCap,
    HandCoins,
    Handshake,
    History,
    KeyRound,
    LayoutDashboard,
    Package,
    PiggyBank,
    ShieldAlert,
    SquareStack,
    Trophy,
    Users,
    Wallet,
    type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';

/** `can`: basta uno de estos permisos para ver el ítem (vacío = todo el personal; «@partner» = puede dar de alta clubes externos). */
type Item = { title: string; route: string; icon: LucideIcon; can: string[] };

const groups: { title: string; items: Item[] }[] = [
    {
        title: 'Operación',
        items: [
            { title: 'Inicio', route: 'admin.dashboard', icon: LayoutDashboard, can: [] },
            { title: 'Reservas', route: 'admin.reservations.grid', icon: CalendarDays, can: ['reservations.view'] },
            { title: 'Caja y rendiciones', route: 'admin.cash.index', icon: Wallet, can: ['cash.view'] },
            { title: 'Deudores', route: 'admin.debts.index', icon: HandCoins, can: ['cash.view'] },
            { title: 'Productos', route: 'admin.products.index', icon: Package, can: ['products.manage', 'products.restock'] },
            { title: 'Jugadores', route: 'admin.members.index', icon: Users, can: ['members.view'] },
            { title: 'Turnos del personal', route: 'admin.shifts.index', icon: CalendarClock, can: ['shifts.view'] },
            { title: 'Torneos', route: 'admin.tournaments.index', icon: Trophy, can: ['tournaments.view'] },
        ],
    },
    {
        title: 'Gestión',
        items: [
            { title: 'Profesores', route: 'admin.coaches.index', icon: GraduationCap, can: ['coaches.manage'] },
            { title: 'Sanciones', route: 'admin.sanctions.index', icon: ShieldAlert, can: ['sanctions.manage'] },
            { title: 'Finanzas', route: 'admin.finance.index', icon: PiggyBank, can: ['finance.view'] },
            { title: 'Reportes', route: 'admin.reports.index', icon: BarChart3, can: ['reports.view'] },
        ],
    },
    {
        title: 'Club',
        items: [
            { title: 'Canchas y tarifas', route: 'admin.courts.index', icon: SquareStack, can: ['courts.manage'] },
            { title: 'Datos del club', route: 'admin.club.edit', icon: Building2, can: ['club.settings'] },
            { title: 'Perfiles y permisos', route: 'admin.profiles.index', icon: KeyRound, can: ['profiles.manage'] },
            { title: 'Auditoría', route: 'admin.audit', icon: History, can: ['audit.view'] },
            { title: 'Clubes externos', route: 'admin.partner-clubs.index', icon: Handshake, can: ['@partner'] },
        ],
    },
];

function pathOf(url: string) {
    try {
        return new URL(url, window.location.origin).pathname.replace(/\/$/, '');
    } catch {
        return url;
    }
}

/** Permisos del perfil en el club activo: can('finance.view') o can('a', 'b') (basta uno). */
export function useCan() {
    const permissions = usePage<SharedData>().props.auth.permissions ?? [];
    return (...p: string[]) => p.some((x) => permissions.includes(x));
}

export function useRoles() {
    const roles = usePage<SharedData>().props.auth.roles;
    return {
        roles,
        has: (...r: RoleValue[]) => r.some((x) => roles.includes(x)),
        isAdmin: roles.includes('dueno') || roles.includes('admin'),
        isOwner: roles.includes('dueno'),
    };
}

export default function AdminLayout({ title, children, wide = false }: { title: string; children: React.ReactNode; wide?: boolean }) {
    const { club, auth } = usePage<SharedData>().props;
    const page = usePage();
    const can = useCan();
    const [open, setOpen] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('sidebar') !== 'false' : true));
    const current = pathOf(page.url);

    const isActive = (r: string) => {
        const p = pathOf(route(r));
        if (r === 'admin.dashboard') return current === p;
        return current === p || current.startsWith(p + '/');
    };

    return (
        <SidebarProvider
            open={open}
            onOpenChange={(v) => {
                setOpen(v);
                localStorage.setItem('sidebar', String(v));
            }}
            style={club?.color ? ({ '--club': club.color } as React.CSSProperties) : undefined}
        >
            <Head title={title} />
            <Sidebar collapsible="icon" className="border-r-0">
                <SidebarHeader className="pt-4">
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <ClubSwitcher />
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarHeader>
                <SidebarContent>
                    {groups.map((g) => {
                        const items = g.items.filter(
                            (i) => i.can.length === 0 || i.can.some((x) => (x === '@partner' ? !!club?.can_partner : can(x))),
                        );
                        if (!items.length) return null;
                        return (
                            <SidebarGroup key={g.title}>
                                <SidebarGroupLabel className="text-sidebar-foreground/50 text-[10px] tracking-widest uppercase">
                                    {g.title}
                                </SidebarGroupLabel>
                                <SidebarMenu>
                                    {items.map((i) => (
                                        <SidebarMenuButton
                                            key={i.route}
                                            asChild
                                            isActive={isActive(i.route)}
                                            tooltip={i.title}
                                            className="data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground h-9 font-medium data-[active=true]:font-semibold"
                                        >
                                            <Link href={route(i.route)} prefetch>
                                                <i.icon />
                                                <span>
                                                    {i.route === 'admin.courts.index' && club?.edition === 'tournaments' ? 'Canchas' : i.title}
                                                </span>
                                            </Link>
                                        </SidebarMenuButton>
                                    ))}
                                </SidebarMenu>
                            </SidebarGroup>
                        );
                    })}
                </SidebarContent>
                <SidebarFooter className="pb-4">
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <SidebarMenuButton asChild tooltip="Ver sitio del club">
                                <a href={route('club.home')} target="_blank" rel="noreferrer">
                                    <ExternalLink />
                                    <span>Ver sitio del club</span>
                                </a>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                            {auth.user && (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
                                            <span className="bg-sidebar-accent text-sidebar-accent-foreground flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-bold">
                                                {auth.user.photo ? (
                                                    <img src={auth.user.photo} alt="" className="size-full object-cover" />
                                                ) : (
                                                    initials(auth.user.name)
                                                )}
                                            </span>
                                            <span className="grid flex-1 text-left text-sm leading-tight">
                                                <span className="text-sidebar-accent-foreground truncate font-semibold">{auth.user.name}</span>
                                                <span className="truncate text-xs">{auth.profile_label}</span>
                                            </span>
                                            <ChevronsUpDown className="ml-auto size-4" />
                                        </SidebarMenuButton>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent className="min-w-56 rounded-lg" side="top" align="start">
                                        <UserMenuContent user={auth.user} />
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            )}
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarFooter>
            </Sidebar>
            <SidebarInset className="bg-background min-w-0">
                <header className="bg-background/85 sticky top-0 z-20 flex h-14 items-center gap-3 border-b px-4 backdrop-blur md:hidden">
                    <SidebarTrigger />
                    <span className="font-display truncate font-bold">{club?.name}</span>
                </header>
                <div className="hidden md:block">
                    <SidebarTrigger className="text-muted-foreground absolute top-3 left-2 z-20" />
                </div>
                <main className={wide ? 'w-full px-4 py-6 md:px-8 md:py-8' : 'mx-auto w-full max-w-7xl px-4 py-6 md:px-8 md:py-8'}>{children}</main>
            </SidebarInset>
            <FlashToaster />
        </SidebarProvider>
    );
}

function ClubSwitcher() {
    const { club, auth } = usePage<SharedData>().props;
    if (!club) return null;
    const others = auth.staff_clubs.filter((c) => c.slug !== club.slug);
    const button = (
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
            <ClubLogo name={club.name} logo={club.logo} color={club.color} className="size-8 rounded-lg" />
            <span className="grid flex-1 text-left leading-tight">
                <span className="font-display truncate font-bold text-white">{club.name}</span>
                <span className="text-sidebar-foreground/70 truncate text-[11px]">
                    {club.edition === 'tournaments' ? (club.organizer ? `Torneos con ${club.organizer.name}` : 'Solo torneos') : 'Panel del club'}
                </span>
            </span>
            {others.length > 0 && <ChevronsUpDown className="ml-auto size-4" />}
        </SidebarMenuButton>
    );
    if (!others.length) return button;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-56" align="start">
                <DropdownMenuLabel className="text-muted-foreground text-xs">Cambiar de club</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {others.map((c) => (
                    <DropdownMenuItem key={c.slug} asChild>
                        <a href={route('admin.dashboard', { club: c.slug })}>{c.name}</a>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
