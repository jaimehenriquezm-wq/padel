import { cn } from '@/lib/utils';
import type { Option } from '@/types';
import { ArrowLeftRight, Banknote, CreditCard, type LucideIcon, NotebookPen, Wallet } from 'lucide-react';

const icons: Record<string, LucideIcon> = { cash: Banknote, transfer: ArrowLeftRight, debit: CreditCard, credit: CreditCard, account: NotebookPen };

/** Botones grandes para elegir el medio de pago: un toque en el teléfono. */
export function MethodPicker({
    methods,
    value,
    onChange,
    className,
}: {
    methods: Option[];
    value: string;
    onChange: (v: string) => void;
    className?: string;
}) {
    return (
        <div className={cn('grid grid-cols-2 gap-2 sm:grid-cols-4', className)} role="radiogroup">
            {methods.map((m) => {
                const Icon = icons[m.value] ?? Wallet;
                const active = m.value === value;
                return (
                    <button
                        key={m.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onChange(m.value)}
                        className={cn(
                            'flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition',
                            active
                                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                : 'bg-background hover:border-primary/40 hover:bg-accent',
                        )}
                    >
                        <Icon className="size-4" />
                        {m.label}
                    </button>
                );
            })}
        </div>
    );
}
