import { Field } from '@/components/padel/field';
import { shortDay } from '@/components/padel/unavailability-editor';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { useForm } from '@inertiajs/react';
import { CalendarClock, Coffee, Loader2, MapPin, Plus, X } from 'lucide-react';
import { type CategoryData, keep } from './types';

export interface TournamentCourt {
    id: number;
    name: string;
    venue?: string | null;
}

// type (no interface): useForm exige tipos con firma de índice implícita.
export type TimeRange = {
    date: string;
    from: string;
    to: string;
};

export interface ScheduleOptions {
    court_ids: number[];
    days: TimeRange[];
    slot_minutes: number;
    rest_minutes: number;
    category_ids: number[] | null;
    free_blocks: TimeRange[];
}

/**
 * Programación automática: una o varias jornadas por día, canchas (propias y de otros clubes), duración del turno,
 * descanso mínimo, categorías y bloques libres para absorber atrasos.
 */
export function ScheduleDialog({
    open,
    onOpenChange,
    tournament,
    courts,
    categories,
    options,
    onManageCourts,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    courts: TournamentCourt[];
    categories: CategoryData[];
    options: ScheduleOptions;
    onManageCourts?: () => void;
}) {
    const days = tournament.days?.length ? tournament.days : [tournament.starts_on];
    const courtIds = courts.map((c) => c.id);
    const savedCourts = options.court_ids.filter((id) => courtIds.includes(id));
    const drawn = categories.filter((c) => c.has_draw).map((c) => c.id);
    const savedCats = (options.category_ids ?? []).filter((id) => drawn.includes(id));

    const form = useForm({
        court_ids: savedCourts.length ? savedCourts : courtIds,
        days: options.days.length ? options.days : days.map((d) => ({ date: d, from: '09:00', to: '22:00' })),
        slot_minutes: options.slot_minutes as number | '',
        rest_minutes: options.rest_minutes as number | '',
        category_ids: savedCats.length ? savedCats : drawn,
        free_blocks: options.free_blocks,
    });
    const { data, setData, errors, processing } = form;
    const toggle = (key: 'court_ids' | 'category_ids', id: number) =>
        setData(key, data[key].includes(id) ? data[key].filter((x) => x !== id) : [...data[key], id]);
    const pending = categories
        .filter((c) => data.category_ids.includes(c.id))
        .reduce((s, c) => s + c.matches.filter((m) => !m.done && !m.scheduled_at && m.status.value !== 'bye').length, 0);
    const rangeErrors = (key: 'days' | 'free_blocks') =>
        Object.entries(errors as Record<string, string>)
            .filter(([k]) => k === key || k.startsWith(`${key}.`))
            .map(([, v]) => v);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Programar partidos</DialogTitle>
                    <DialogDescription>
                        Asigna cancha y hora a los partidos sin horario, en orden de ronda, sin choques con reservas ni con otros partidos de los
                        mismos jugadores, y respetando las restricciones horarias de cada pareja. Lo que no quepa queda sin horario, con sugerencias.
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="grid gap-5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(route('admin.tournaments.schedule', { tournament: tournament.slug }), {
                            ...keep,
                            onSuccess: () => onOpenChange(false),
                        });
                    }}
                >
                    <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium">Canchas</span>
                            {onManageCourts && (
                                <button type="button" onClick={onManageCourts} className="text-primary text-xs font-semibold hover:underline">
                                    <MapPin className="mr-1 inline size-3.5" />
                                    Canchas de otros clubes
                                </button>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {courts.map((c) => (
                                <label
                                    key={c.id}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
                                        data.court_ids.includes(c.id) ? 'border-primary bg-primary/5' : 'text-muted-foreground',
                                    )}
                                >
                                    <Checkbox checked={data.court_ids.includes(c.id)} onCheckedChange={() => toggle('court_ids', c.id)} />
                                    {c.name}
                                </label>
                            ))}
                        </div>
                        {errors.court_ids && <p className="text-destructive mt-1 text-sm">{errors.court_ids}</p>}
                    </div>

                    <RangeList
                        title="Jornadas"
                        hint="Uno o más horarios por día. Se llenan en orden: primero la primera jornada."
                        icon={CalendarClock}
                        days={days}
                        value={data.days}
                        onChange={(v) => setData('days', v)}
                        addLabel="Agregar jornada"
                        defaults={{ from: '09:00', to: '22:00' }}
                        errors={rangeErrors('days')}
                        minItems={1}
                    />

                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Minutos por partido" error={errors.slot_minutes}>
                            <Input
                                type="number"
                                min={15}
                                max={180}
                                step={5}
                                value={data.slot_minutes}
                                onChange={(e) => setData('slot_minutes', e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                            />
                        </Field>
                        <Field label="Descanso entre partidos" error={errors.rest_minutes} hint="Minutos mínimos para que una pareja vuelva a jugar.">
                            <Input
                                type="number"
                                min={0}
                                max={180}
                                step={5}
                                value={data.rest_minutes}
                                onChange={(e) => setData('rest_minutes', e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                            />
                        </Field>
                    </div>

                    <RangeList
                        title="Bloques libres"
                        hint="Ventanas sin partidos para absorber atrasos (p. ej. a la hora de almuerzo)."
                        icon={Coffee}
                        days={days}
                        value={data.free_blocks}
                        onChange={(v) => setData('free_blocks', v)}
                        addLabel="Agregar bloque libre"
                        defaults={{ from: '14:00', to: '15:00' }}
                        errors={rangeErrors('free_blocks')}
                        minItems={0}
                    />

                    <div>
                        <div className="mb-2 text-[13px] font-medium">Categorías</div>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {categories.map((c) => (
                                <label
                                    key={c.id}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition',
                                        !c.has_draw && 'opacity-50',
                                    )}
                                >
                                    <Checkbox
                                        checked={data.category_ids.includes(c.id)}
                                        disabled={!c.has_draw}
                                        onCheckedChange={() => toggle('category_ids', c.id)}
                                    />
                                    <span className="flex-1 font-medium">{c.full_name}</span>
                                    {!c.has_draw && <span className="text-muted-foreground text-xs">Sin sorteo</span>}
                                </label>
                            ))}
                        </div>
                    </div>
                    <div className="bg-muted/50 rounded-xl px-3 py-2 text-sm">
                        <strong className="tabular">{pending}</strong> partidos sin horario en las categorías elegidas.
                    </div>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={processing || !data.court_ids.length || !data.category_ids.length || !data.days.length}>
                            {processing ? <Loader2 className="animate-spin" /> : <CalendarClock />} Programar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function RangeList({
    title,
    hint,
    icon: Icon,
    days,
    value,
    onChange,
    addLabel,
    defaults,
    errors,
    minItems,
}: {
    title: string;
    hint: string;
    icon: typeof CalendarClock;
    days: string[];
    value: TimeRange[];
    onChange: (v: TimeRange[]) => void;
    addLabel: string;
    defaults: { from: string; to: string };
    errors: string[];
    minItems: number;
}) {
    const update = (k: number, patch: Partial<TimeRange>) => onChange(value.map((r, i) => (i === k ? { ...r, ...patch } : r)));
    const add = () => {
        const last = value[value.length - 1];
        const next = last ? (days[days.indexOf(last.date) + 1] ?? last.date) : days[0];
        onChange([...value, { date: next, ...defaults }]);
    };
    // Días fuera del torneo (p. ej. si se cambiaron las fechas) siguen visibles para poder corregirlos.
    const options = Array.from(new Set([...days, ...value.map((r) => r.date)])).sort();

    return (
        <div>
            <div className="mb-1 flex items-center gap-1.5 text-[13px] font-medium">
                <Icon className="text-primary size-4" /> {title}
            </div>
            <p className="text-muted-foreground mb-2 text-xs">{hint}</p>
            <div className="grid gap-2">
                {value.map((r, k) => (
                    <div key={k} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
                        <select
                            value={r.date}
                            onChange={(e) => update(k, { date: e.target.value })}
                            aria-label="Día"
                            className="border-input bg-background h-9 rounded-md border px-2 text-sm capitalize"
                        >
                            {options.map((d) => (
                                <option key={d} value={d}>
                                    {shortDay(d)} · {d.split('-').reverse().slice(0, 2).join('/')}
                                </option>
                            ))}
                        </select>
                        <Input
                            type="time"
                            value={r.from}
                            onChange={(e) => update(k, { from: e.target.value })}
                            className="h-9 w-28"
                            aria-label="Desde"
                        />
                        <Input type="time" value={r.to} onChange={(e) => update(k, { to: e.target.value })} className="h-9 w-28" aria-label="Hasta" />
                        <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="text-muted-foreground hover:text-destructive size-8"
                            onClick={() => onChange(value.filter((_, i) => i !== k))}
                            disabled={value.length <= minItems}
                            aria-label="Quitar"
                        >
                            <X />
                        </Button>
                    </div>
                ))}
            </div>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={add}>
                <Plus /> {addLabel}
            </Button>
            {errors.length > 0 && <p className="text-destructive mt-1 text-sm">{Array.from(new Set(errors)).join(' ')}</p>}
        </div>
    );
}
