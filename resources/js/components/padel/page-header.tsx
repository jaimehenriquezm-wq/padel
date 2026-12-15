import { cn } from '@/lib/utils';

export function PageHeader({
    title,
    description,
    actions,
    eyebrow,
    className,
}: {
    title: React.ReactNode;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    eyebrow?: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
            <div className="min-w-0">
                {eyebrow && <div className="text-primary mb-1 text-xs font-semibold tracking-wider uppercase">{eyebrow}</div>}
                <h1 className="truncate text-2xl font-bold sm:text-3xl">{title}</h1>
                {description && <p className="text-muted-foreground mt-1 text-sm">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

export function SectionTitle({ children, action, className }: { children: React.ReactNode; action?: React.ReactNode; className?: string }) {
    return (
        <div className={cn('mb-3 flex items-center justify-between gap-2', className)}>
            <h2 className="text-base font-bold">{children}</h2>
            {action}
        </div>
    );
}
