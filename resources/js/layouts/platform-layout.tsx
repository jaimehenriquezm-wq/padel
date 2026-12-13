import { PadeleaMark } from '@/components/padel/club-logo';
import { FlashToaster } from '@/components/padel/flash-toaster';
import type { SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/react';
import { LogOut } from 'lucide-react';

/** Consola de la plataforma (superadministrador): clubes, suscripciones. */
export default function PlatformLayout({ title, children }: { title: string; children: React.ReactNode }) {
    const { auth } = usePage<SharedData>().props;
    return (
        <div className="min-h-screen bg-background">
            <Head title={title} />
            <header className="bg-court-pattern text-white">
                <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
                    <Link href={route('platform.clubs.index')}>
                        <PadeleaMark light />
                    </Link>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold">Plataforma</span>
                    <div className="ml-auto flex items-center gap-4 text-sm">
                        <span className="hidden text-white/70 sm:inline">{auth.user?.name}</span>
                        <Link href={route('logout')} method="post" as="button" className="flex items-center gap-1.5 text-white/80 hover:text-white">
                            <LogOut className="size-4" /> Salir
                        </Link>
                    </div>
                </div>
            </header>
            <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
            <FlashToaster />
        </div>
    );
}
