import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

export function ClubLogo({ name, logo, color, className }: { name: string; logo?: string | null; color?: string | null; className?: string }) {
    if (logo) {
        return <img src={logo} alt={name} className={cn('size-9 shrink-0 rounded-xl bg-white object-contain', className)} />;
    }
    return (
        <div
            className={cn('font-display flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white', className)}
            style={{ background: color ?? 'var(--primary)' }}
        >
            {initials(name)}
        </div>
    );
}

/** Marca de la plataforma: pelota lima + palabra. */
export function PadeleaMark({ className, light = false }: { className?: string; light?: boolean }) {
    return (
        <span
            className={cn(
                'font-display inline-flex items-center gap-2 text-lg font-extrabold tracking-tight',
                light ? 'text-white' : 'text-foreground',
                className,
            )}
        >
            <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
                <circle cx="16" cy="16" r="14" fill="var(--ball)" />
                <path d="M5 9c6 3 6 11 0 14M27 9c-6 3-6 11 0 14" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
            </svg>
            padelea
        </span>
    );
}
