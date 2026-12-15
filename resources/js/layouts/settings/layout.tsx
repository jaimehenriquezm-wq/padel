import { PadeleaMark } from '@/components/padel/club-logo';
import { FlashToaster } from '@/components/padel/flash-toaster';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/react';
import { ArrowLeft, KeyRound, type LucideIcon, Palette, UserRound } from 'lucide-react';

const items: { title: string; route: string; icon: LucideIcon }[] = [
    { title: 'Perfil', route: 'profile.edit', icon: UserRound },
    { title: 'Contraseña', route: 'password.edit', icon: KeyRound },
    { title: 'Apariencia', route: 'appearance', icon: Palette },
];

/** Configuración de la cuenta: página independiente, centrada, con regreso al panel. */
export default function SettingsLayout({ title, children }: { title: string; children: React.ReactNode }) {
    const { auth } = usePage<SharedData>().props;
    const current = typeof window !== 'undefined' ? window.location.pathname : '';

    return (
        <div className="bg-background min-h-screen">
            <Head title={title} />
            <header className="bg-court-pattern text-white">
                <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4">
                    {/* Enlace normal (no Inertia): el panel puede estar en otro subdominio. */}
                    <a href={route('dashboard')} className="flex items-center gap-2 text-sm font-semibold text-white/80 hover:text-white">
                        <ArrowLeft className="size-4" /> Volver
                    </a>
                    <a href={route('home')}>
                        <PadeleaMark light />
                    </a>
                </div>
                <div className="mx-auto flex max-w-4xl items-center gap-4 px-4 pt-4 pb-8">
                    {auth.user && (
                        <span className="bg-ball font-display text-ball-foreground flex size-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold">
                            {initials(auth.user.name)}
                        </span>
                    )}
                    <div className="min-w-0">
                        <h1 className="font-display truncate text-2xl font-bold sm:text-3xl">Mi cuenta</h1>
                        <p className="truncate text-sm text-white/70">{auth.user?.email ?? 'Administra tu perfil y tu contraseña'}</p>
                    </div>
                </div>
            </header>

            <div className="mx-auto grid max-w-4xl gap-6 px-4 py-8 md:grid-cols-[200px_1fr]">
                <nav className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-col md:px-0">
                    {items.map((i) => {
                        const active = current === new URL(route(i.route), window.location.origin).pathname;
                        return (
                            <Link
                                key={i.route}
                                href={route(i.route)}
                                prefetch
                                className={cn(
                                    'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors',
                                    active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                                )}
                            >
                                <i.icon className="size-4" />
                                {i.title}
                            </Link>
                        );
                    })}
                </nav>
                <main className="min-w-0 space-y-6">{children}</main>
            </div>
            <FlashToaster />
        </div>
    );
}

/** Tarjeta de sección dentro de la configuración. */
export function SettingsCard({
    title,
    description,
    children,
    className,
}: {
    title: string;
    description?: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <section className={cn('bg-card rounded-2xl border p-5 shadow-xs sm:p-6', className)}>
            <h2 className="text-lg font-bold">{title}</h2>
            {description && <p className="text-muted-foreground mt-1 text-sm">{description}</p>}
            <div className="mt-5">{children}</div>
        </section>
    );
}
