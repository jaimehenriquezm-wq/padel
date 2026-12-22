import { Button } from '@/components/ui/button';
import type { Option } from '@/types';
import { Loader2, Pencil, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Controles de un pago ya registrado: corregir su método o anularlo (en la ficha de la reserva y en la fila de cada jugador). */

export function VoidPaymentButton({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
    const [sure, setSure] = useState(false);
    useEffect(() => {
        if (!sure) return;
        const t = window.setTimeout(() => setSure(false), 4000);
        return () => window.clearTimeout(t);
    }, [sure]);
    return (
        <Button
            type="button"
            size="sm"
            variant={sure ? 'destructive' : 'ghost'}
            className="h-7 px-2 text-xs"
            disabled={busy}
            onClick={() => (sure ? onConfirm() : setSure(true))}
            title="Anula este pago (por ejemplo, si se registró dos veces)"
        >
            {busy ? <Loader2 className="animate-spin" /> : <Undo2 />}
            {sure ? '¿Anular?' : 'Anular'}
        </Button>
    );
}

/** Método de un pago, corregible en el momento (p. ej. se marcó efectivo y era débito). */
export function MethodSwitch({ value, methods, busy, onChange }: { value: string; methods: Option[]; busy: boolean; onChange: (m: string) => void }) {
    return (
        <label
            className="hover:bg-muted relative -ml-1 inline-flex cursor-pointer items-center gap-1 rounded-md px-1"
            title="Cambiar el método de pago"
        >
            {methods.find((m) => m.value === value)?.label ?? value}
            {busy ? <Loader2 className="size-3 animate-spin" /> : <Pencil className="text-muted-foreground size-3" />}
            <select
                className="absolute inset-0 cursor-pointer opacity-0"
                value={value}
                disabled={busy}
                onChange={(e) => e.target.value !== value && onChange(e.target.value)}
                aria-label="Cambiar el método de pago"
            >
                {methods.map((m) => (
                    <option key={m.value} value={m.value}>
                        {m.label}
                    </option>
                ))}
            </select>
        </label>
    );
}
