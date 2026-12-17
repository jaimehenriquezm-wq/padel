import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PlayerLink } from '@/types';
import { Link } from '@inertiajs/react';

/** Foto del jugador recortada en círculo, o sus iniciales si no tiene foto. */
export function PlayerAvatar({ name, photo, className }: { name: string; photo?: string | null; className?: string }) {
    return (
        <span
            className={cn(
                'bg-muted text-muted-foreground font-display flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold',
                className,
            )}
        >
            {photo ? <img src={photo} alt={name} className="size-full object-cover" loading="lazy" /> : initials(name)}
        </span>
    );
}

/** Enlace al perfil público del jugador en el club. */
export function playerHref(id: number): string {
    return route('club.players.show', { user: id });
}

/** Nombres de una pareja, cada uno enlazado a su perfil («Ana Pérez / Bea Soto»). */
export function PlayerNames({ players, fallback, className }: { players?: PlayerLink[]; fallback?: string; className?: string }) {
    if (!players || players.length === 0) return <span className={className}>{fallback}</span>;
    return (
        <span className={className}>
            {players.map((p, i) => (
                <span key={p.id}>
                    {i > 0 && ' / '}
                    <Link href={playerHref(p.id)} className="hover:text-club hover:underline">
                        {p.name}
                    </Link>
                </span>
            ))}
        </span>
    );
}
