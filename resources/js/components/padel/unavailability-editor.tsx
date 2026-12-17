import { NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Unavailability } from '@/types';
import { Plus, X } from 'lucide-react';

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «sáb 20» */
export function shortDay(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return `${DAYS[date.getDay()]} ${d}`;
}

/** Igual que AvailabilityService::describe: «No puede: jue 18 (todo el día), sáb 20 antes de 12:00». */
export function describeUnavailability(items: Unavailability[] | null | undefined): string | null {
    if (!items?.length) return null;
    return (
        'No puede: ' +
        items
            .map((i) => {
                const day = shortDay(i.date);
                if (!i.from && !i.to) return `${day} (todo el día)`;
                if (!i.from) return `${day} antes de ${i.to}`;
                if (!i.to) return `${day} desde las ${i.from}`;
                return `${day} de ${i.from} a ${i.to}`;
            })
            .join(', ')
    );
}

type Mode = 'all' | 'before' | 'after' | 'between';

const modeOf = (i: Unavailability): Mode => (!i.from && !i.to ? 'all' : !i.from ? 'before' : !i.to ? 'after' : 'between');

/** Lista editable de restricciones horarias para los días del torneo. */
export function UnavailabilityEditor({
    days,
    value,
    onChange,
    disabled,
}: {
    days: string[];
    value: Unavailability[];
    onChange: (v: Unavailability[]) => void;
    disabled?: boolean;
}) {
    const update = (k: number, patch: Partial<Unavailability>) => onChange(value.map((it, i) => (i === k ? { ...it, ...patch } : it)));
    const setMode = (k: number, mode: Mode) => {
        const it = value[k];
        update(k, {
            from: mode === 'after' || mode === 'between' ? (it.from ?? '18:00') : null,
            to: mode === 'before' || mode === 'between' ? (it.to ?? '12:00') : null,
        });
    };
    const add = () => {
        const used = new Set(value.map((v) => v.date));
        onChange([...value, { date: days.find((d) => !used.has(d)) ?? days[0], from: null, to: null }]);
    };

    if (!days.length) return null;

    return (
        <div className="grid gap-2">
            {value.map((it, k) => {
                const mode = modeOf(it);
                return (
                    <div key={k} className="bg-muted/30 flex flex-wrap items-center gap-2 rounded-xl border p-2">
                        <NativeSelect
                            value={it.date}
                            onChange={(e) => update(k, { date: e.target.value })}
                            className="h-9 w-auto min-w-24 capitalize"
                            aria-label="Día"
                            disabled={disabled}
                        >
                            {days.map((d) => (
                                <option key={d} value={d}>
                                    {shortDay(d)}
                                </option>
                            ))}
                        </NativeSelect>
                        <NativeSelect
                            value={mode}
                            onChange={(e) => setMode(k, e.target.value as Mode)}
                            className="h-9 w-auto"
                            aria-label="Horario"
                            disabled={disabled}
                        >
                            <option value="all">Todo el día</option>
                            <option value="before">Antes de</option>
                            <option value="after">Desde las</option>
                            <option value="between">Entre</option>
                        </NativeSelect>
                        {(mode === 'after' || mode === 'between') && (
                            <Input
                                type="time"
                                value={it.from ?? ''}
                                onChange={(e) => update(k, { from: e.target.value || null })}
                                className="h-9 w-28"
                                aria-label="Desde"
                                disabled={disabled}
                            />
                        )}
                        {mode === 'between' && <span className="text-muted-foreground text-sm">y</span>}
                        {(mode === 'before' || mode === 'between') && (
                            <Input
                                type="time"
                                value={it.to ?? ''}
                                onChange={(e) => update(k, { to: e.target.value || null })}
                                className="h-9 w-28"
                                aria-label="Hasta"
                                disabled={disabled}
                            />
                        )}
                        <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="text-muted-foreground hover:text-destructive ml-auto size-8"
                            onClick={() => onChange(value.filter((_, i) => i !== k))}
                            aria-label="Quitar restricción"
                            disabled={disabled}
                        >
                            <X />
                        </Button>
                    </div>
                );
            })}
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={add} disabled={disabled || value.length >= 20}>
                    <Plus /> Agregar día u horario
                </Button>
                {value.length > 0 && <span className="text-muted-foreground text-xs">{describeUnavailability(value)}</span>}
            </div>
        </div>
    );
}
