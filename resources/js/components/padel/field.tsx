import InputError from '@/components/input-error';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** Etiqueta + control + error de validación. */
export function Field({
    label,
    error,
    hint,
    children,
    className,
    htmlFor,
}: {
    label?: React.ReactNode;
    error?: string;
    hint?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    htmlFor?: string;
}) {
    return (
        <div className={cn('grid gap-1.5', className)}>
            {label && (
                <Label htmlFor={htmlFor} className="text-[13px]">
                    {label}
                </Label>
            )}
            {children}
            {hint && !error && <p className="text-muted-foreground text-xs">{hint}</p>}
            <InputError message={error} />
        </div>
    );
}

/** <select> nativo con el estilo de los inputs: rápido y accesible en móviles. */
export function NativeSelect({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
    return (
        <select
            className={cn(
                'border-input bg-background ring-offset-background focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50',
                className,
            )}
            {...props}
        >
            {children}
        </select>
    );
}

/** Input de pesos chilenos: muestra separador de miles y entrega un entero. */
export function MoneyInput({
    value,
    onChange,
    className,
    ...props
}: { value: number | '' | null; onChange: (v: number | '') => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
    const shown = value === '' || value === null ? '' : new Intl.NumberFormat('es-CL').format(value);
    return (
        <div className={cn('relative', className)}>
            <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">$</span>
            <input
                inputMode="numeric"
                className="tabular border-input bg-background ring-offset-background focus-visible:ring-ring flex h-10 w-full rounded-md border py-2 pr-3 pl-7 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                value={shown}
                onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    onChange(digits === '' ? '' : parseInt(digits, 10));
                }}
                {...props}
            />
        </div>
    );
}
