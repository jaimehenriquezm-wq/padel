import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

export function EmptyState({
    icon: Icon,
    title,
    description,
    action,
    className,
}: {
    icon?: LucideIcon;
    title: string;
    description?: React.ReactNode;
    action?: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center', className)}>
            {Icon && (
                <div className="bg-muted text-muted-foreground mb-3 flex size-12 items-center justify-center rounded-2xl">
                    <Icon className="size-6" />
                </div>
            )}
            <div className="font-semibold">{title}</div>
            {description && <p className="text-muted-foreground mt-1 max-w-sm text-sm">{description}</p>}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
