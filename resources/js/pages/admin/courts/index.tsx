import { Segmented, SwitchRow } from '@/components/club-admin/common';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout from '@/layouts/admin-layout';
import { clp, clpShort, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Court, SharedData } from '@/types';
import { useForm, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    CalendarOff,
    Check,
    Clock,
    Lightbulb,
    Pencil,
    Plus,
    Save,
    Sparkles,
    SquareStack,
    Star,
    Sun,
    Tag,
    Trash2,
    Warehouse,
} from 'lucide-react';
import { useState } from 'react';

interface RateRow {
    id: number;
    name: string;
    court_id: number | null;
    court: string;
    weekdays: number[];
    starts_at: string;
    ends_at: string;
    duration_minutes: number;
    price: number;
    member_price: number | null;
    valid_from: string | null;
    valid_until: string | null;
    active: boolean;
}

interface HourRow {
    weekday: number;
    label: string;
    closed: boolean;
    opens_at: string;
    closes_at: string;
}

interface SpecialDay {
    id: number;
    date: string;
    label: string;
    name: string | null;
    closed: boolean;
    opens_at: string | null;
    closes_at: string | null;
}

interface Props {
    courts: Court[];
    rates: RateRow[];
    hours: HourRow[];
    special_days: SpecialDay[];
    statuses: Record<string, string>;
    wall_types: Record<string, string>;
}

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

function weekdaysLabel(days: number[]) {
    const s = [...days].sort();
    if (s.join() === '1,2,3,4,5,6,7') return 'Todos los días';
    if (s.join() === '1,2,3,4,5') return 'Lunes a viernes';
    if (s.join() === '6,7') return 'Fin de semana';
    return s.map((d) => DAY_NAMES[d - 1].slice(0, 3)).join(', ');
}

export default function CourtsIndex({ courts, rates, hours, special_days, statuses, wall_types }: Props) {
    const [tab, setTab] = useState(
        () => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null) ?? 'canchas',
    );

    // Un club «Solo torneos» solo necesita sus canchas, para programar los partidos.
    const tournamentsOnly = usePage<SharedData>().props.club?.edition === 'tournaments';

    return (
        <AdminLayout title={tournamentsOnly ? 'Canchas' : 'Canchas y tarifas'}>
            <PageHeader
                eyebrow="Club"
                title={tournamentsOnly ? 'Canchas' : 'Canchas y tarifas'}
                description={
                    tournamentsOnly
                        ? 'Las canchas donde se programan los partidos de los torneos.'
                        : 'Configura tus canchas, cuánto cobras y cuándo abre el club.'
                }
            />

            <Tabs value={tournamentsOnly ? 'canchas' : tab} onValueChange={setTab} className="mt-6">
                <TabsList className={tournamentsOnly ? 'hidden' : undefined}>
                    <TabsTrigger value="canchas">
                        <SquareStack /> Canchas
                    </TabsTrigger>
                    <TabsTrigger value="tarifas">
                        <Tag /> Tarifas
                    </TabsTrigger>
                    <TabsTrigger value="horario">
                        <Clock /> Horario
                    </TabsTrigger>
                    <TabsTrigger value="especiales">
                        <CalendarOff /> Días especiales
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="canchas">
                    <CourtsTab
                        courts={courts}
                        statuses={statuses}
                        wallTypes={wall_types}
                        rateDurations={Array.from(new Set(rates.filter((r) => r.active).map((r) => r.duration_minutes)))}
                    />
                </TabsContent>
                <TabsContent value="tarifas">
                    <RatesTab rates={rates} courts={courts} hours={hours} />
                </TabsContent>
                <TabsContent value="horario">
                    <HoursTab hours={hours} />
                </TabsContent>
                <TabsContent value="especiales">
                    <SpecialDaysTab days={special_days} />
                </TabsContent>
            </Tabs>
        </AdminLayout>
    );
}

/* ───────────────────────────── Canchas ───────────────────────────── */

function CourtsTab({
    courts,
    statuses,
    wallTypes,
    rateDurations,
}: {
    courts: Court[];
    statuses: Record<string, string>;
    wallTypes: Record<string, string>;
    rateDurations: number[];
}) {
    const [editing, setEditing] = useState<Court | 'new' | null>(null);

    return (
        <>
            <SectionTitle
                action={
                    <Button size="sm" onClick={() => setEditing('new')}>
                        <Plus /> Nueva cancha
                    </Button>
                }
            >
                {courts.length} {courts.length === 1 ? 'cancha' : 'canchas'}
            </SectionTitle>
            {courts.length === 0 ? (
                <EmptyState icon={SquareStack} title="Aún no hay canchas" description="Crea tu primera cancha para empezar a recibir reservas." />
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {courts.map((c) => (
                        <button
                            type="button"
                            key={c.id}
                            onClick={() => setEditing(c)}
                            className={cn(
                                'group bg-card hover:border-primary/40 overflow-hidden rounded-2xl border text-left shadow-xs transition hover:shadow-md',
                                c.status.value === 'retired' && 'opacity-60',
                            )}
                        >
                            {/* mini cancha */}
                            <div className={cn('relative h-28 overflow-hidden', c.indoor ? 'bg-court' : 'bg-sky-600')}>
                                <div className="absolute inset-x-6 inset-y-4 rounded-sm border-2 border-white/40">
                                    <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/70" />
                                    <div className="absolute inset-x-0 top-1/2 h-px bg-white/30" />
                                    <div className="absolute inset-y-0 left-[22%] w-px bg-white/30" />
                                    <div className="absolute inset-y-0 right-[22%] w-px bg-white/30" />
                                </div>
                                <div className="absolute top-3 left-3 flex gap-1.5">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                                        {c.indoor ? <Warehouse className="size-3" /> : <Sun className="size-3" />}
                                        {c.indoor ? 'Techada' : 'Al aire libre'}
                                    </span>
                                    {c.is_single && (
                                        <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                                            Single
                                        </span>
                                    )}
                                </div>
                                <div className="font-display absolute right-3 bottom-3 text-3xl font-extrabold text-white/90">{c.sort || ''}</div>
                                <span className="text-court absolute top-3 right-3 flex size-7 items-center justify-center rounded-full bg-white/90 opacity-0 transition group-hover:opacity-100">
                                    <Pencil className="size-3.5" />
                                </span>
                            </div>
                            <div className="p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="font-display truncate text-lg font-bold">{c.name}</div>
                                    <EnumBadge value={c.status} />
                                </div>
                                <div className="text-muted-foreground mt-2 flex flex-wrap gap-1.5 text-xs">
                                    {c.wall_type && <span className="bg-muted rounded-md px-2 py-0.5">{wallTypes[c.wall_type]}</span>}
                                    {c.surface && <span className="bg-muted rounded-md px-2 py-0.5">{c.surface}</span>}
                                    {c.has_lighting && (
                                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                                            <Lightbulb className="size-3" /> Luz{c.lighting_surcharge ? ` +${clp(c.lighting_surcharge)}` : ''}
                                        </span>
                                    )}
                                </div>
                                <div className="mt-3 flex items-center gap-1.5">
                                    {[60, 90, 120].map((d) => (
                                        <span
                                            key={d}
                                            className={cn(
                                                'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                c.durations.includes(d)
                                                    ? 'bg-ball/30 dark:text-ball text-lime-900'
                                                    : 'bg-muted text-muted-foreground/50 line-through',
                                            )}
                                        >
                                            {d}′
                                        </span>
                                    ))}
                                </div>
                                {c.description && <p className="text-muted-foreground mt-2 line-clamp-2 text-xs">{c.description}</p>}
                            </div>
                        </button>
                    ))}
                </div>
            )}
            {editing && (
                <CourtDialog
                    court={editing === 'new' ? null : editing}
                    statuses={statuses}
                    wallTypes={wallTypes}
                    onClose={() => setEditing(null)}
                    nextSort={courts.length + 1}
                    rateDurations={rateDurations}
                />
            )}
        </>
    );
}

function CourtDialog({
    court,
    statuses,
    wallTypes,
    onClose,
    nextSort,
    rateDurations,
}: {
    court: Court | null;
    statuses: Record<string, string>;
    wallTypes: Record<string, string>;
    onClose: () => void;
    nextSort: number;
    rateDurations: number[];
}) {
    const form = useForm({
        name: court?.name ?? '',
        sort: court?.sort ?? nextSort,
        indoor: court?.indoor ?? false,
        wall_type: court?.wall_type ?? 'panoramic',
        is_single: court?.is_single ?? false,
        surface: court?.surface ?? '',
        has_lighting: court?.has_lighting ?? true,
        lighting_surcharge: (court?.lighting_surcharge ?? 0) as number | '',
        status: court?.status.value ?? 'active',
        durations: court?.durations ?? [60, 90, 120],
        description: court?.description ?? '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const opts = { preserveScroll: true, onSuccess: onClose };
        if (court) form.put(route('admin.courts.update', court.id), opts);
        else form.post(route('admin.courts.store'), opts);
    };

    const toggleDuration = (d: number) => {
        const cur = form.data.durations;
        form.setData('durations', cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b));
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle>{court ? `Editar ${court.name}` : 'Nueva cancha'}</DialogTitle>
                        <DialogDescription>Lo que pongas aquí se muestra a los jugadores al reservar.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-[1fr_90px] gap-3">
                        <Field label="Nombre" error={form.errors.name}>
                            <Input value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} placeholder="Cancha 1" autoFocus />
                        </Field>
                        <Field label="Orden" error={form.errors.sort}>
                            <Input type="number" min={0} value={form.data.sort} onChange={(e) => form.setData('sort', Number(e.target.value))} />
                        </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Tipo de pared" error={form.errors.wall_type}>
                            <NativeSelect value={form.data.wall_type} onChange={(e) => form.setData('wall_type', e.target.value)}>
                                {Object.entries(wallTypes).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Superficie" error={form.errors.surface}>
                            <Input
                                value={form.data.surface}
                                onChange={(e) => form.setData('surface', e.target.value)}
                                placeholder="Césped sintético"
                            />
                        </Field>
                    </div>
                    <Field label="Estado" error={form.errors.status}>
                        <Segmented
                            value={form.data.status}
                            onChange={(v) => form.setData('status', v)}
                            options={Object.entries(statuses).map(([value, label]) => ({ value, label }))}
                            className="w-full"
                        />
                    </Field>
                    <div className="grid gap-2 sm:grid-cols-2">
                        <SwitchRow
                            label="Techada"
                            hint="Se juega con lluvia"
                            checked={form.data.indoor}
                            onChange={(v) => form.setData('indoor', v)}
                        />
                        <SwitchRow
                            label="Cancha single"
                            hint="Para 2 jugadores"
                            checked={form.data.is_single}
                            onChange={(v) => form.setData('is_single', v)}
                        />
                    </div>
                    <div className="bg-muted/30 rounded-xl border p-3">
                        <SwitchRow
                            label="Tiene iluminación"
                            checked={form.data.has_lighting}
                            onChange={(v) => form.setData('has_lighting', v)}
                            className="border-0 bg-transparent px-1 py-1"
                        />
                        {form.data.has_lighting && (
                            <Field
                                label="Recargo por luz"
                                hint="Se suma al precio cuando se usa la luz. Déjalo en 0 si no cobras."
                                error={form.errors.lighting_surcharge}
                                className="mt-2 px-1"
                            >
                                <MoneyInput value={form.data.lighting_surcharge} onChange={(v) => form.setData('lighting_surcharge', v)} />
                            </Field>
                        )}
                    </div>
                    <Field
                        label="Duraciones que se pueden reservar"
                        error={form.errors.durations}
                        hint="Toca cada duración para activarla o quitarla. Si arriendas solo por hora y media, deja marcada solo la de 90."
                    >
                        <div className="grid grid-cols-3 gap-2">
                            {[60, 90, 120].map((d) => {
                                const on = form.data.durations.includes(d);
                                return (
                                    <button
                                        type="button"
                                        key={d}
                                        onClick={() => toggleDuration(d)}
                                        className={cn(
                                            'h-14 rounded-xl border-2 text-center transition',
                                            'relative',
                                            on
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'border-border text-muted-foreground hover:border-primary/40 border-dashed opacity-70',
                                        )}
                                        aria-pressed={on}
                                    >
                                        {on && <Check className="absolute top-1.5 right-1.5 size-3.5" />}
                                        <div className="font-display text-lg leading-none font-bold">{d}</div>
                                        <div className="text-[11px]">{on ? 'minutos · sí' : 'minutos · no'}</div>
                                    </button>
                                );
                            })}
                        </div>
                        {rateDurations.length > 0 && !form.data.durations.some((d) => rateDurations.includes(d)) && (
                            <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                                Tus tarifas son de {rateDurations.join(' y ')} minutos, pero esta cancha no tiene esa duración: el precio se calculará
                                en proporción. Marca {rateDurations.join(' o ')}.
                            </p>
                        )}
                    </Field>
                    <Field label="Descripción" error={form.errors.description}>
                        <Textarea
                            rows={2}
                            value={form.data.description}
                            onChange={(e) => form.setData('description', e.target.value)}
                            placeholder="Techada, panorámica, junto al café."
                        />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <Save /> {court ? 'Guardar' : 'Crear cancha'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/* ───────────────────────────── Tarifas ───────────────────────────── */

const BAND_COLORS = ['bg-sky-500', 'bg-primary', 'bg-violet-500', 'bg-amber-500', 'bg-rose-500', 'bg-emerald-500', 'bg-lime-500', 'bg-fuchsia-500'];

function RatesTab({ rates, courts, hours }: { rates: RateRow[]; courts: Court[]; hours: HourRow[] }) {
    const [editing, setEditing] = useState<RateRow | 'new' | null>(null);
    const [presets, setPresets] = useState(false);
    const activeRates = rates.filter((r) => r.active);
    const durations = Array.from(new Set(activeRates.map((r) => r.duration_minutes))).sort((a, b) => a - b);
    const [duration, setDuration] = useState<number>(durations.includes(90) ? 90 : (durations[0] ?? 90));
    const colorOf = new Map<number, string>(rates.map((r, i) => [r.id, BAND_COLORS[i % BAND_COLORS.length]]));

    // Rango horario del gráfico: desde la apertura más temprana al cierre más tardío.
    const open = hours.filter((h) => !h.closed);
    const dayStart = Math.min(...open.map((h) => toMinutes(h.opens_at)), ...activeRates.map((r) => toMinutes(r.starts_at)), 8 * 60);
    const dayEnd = Math.max(...open.map((h) => toMinutes(h.closes_at)), ...activeRates.map((r) => toMinutes(r.ends_at)), 22 * 60);
    const span = Math.max(dayEnd - dayStart, 60);
    const ticks: number[] = [];
    for (let t = Math.ceil(dayStart / 120) * 120; t <= dayEnd; t += 120) ticks.push(t);

    return (
        <>
            {/* Resumen semanal */}
            <div className="bg-card rounded-2xl border p-5">
                <SectionTitle
                    action={
                        durations.length > 1 && (
                            <Segmented value={duration} onChange={setDuration} options={durations.map((d) => ({ value: d, label: `${d} min` }))} />
                        )
                    }
                >
                    Así cobras en la semana
                </SectionTitle>
                {activeRates.length === 0 ? (
                    <p className="text-muted-foreground text-sm">Crea una tarifa para ver el resumen.</p>
                ) : (
                    <div className="space-y-1.5">
                        <div className="text-muted-foreground relative ml-12 h-4 text-[10px]">
                            {ticks.map((t) => (
                                <span key={t} className="tabular absolute -translate-x-1/2" style={{ left: `${((t - dayStart) / span) * 100}%` }}>
                                    {String(t / 60).padStart(2, '0')}h
                                </span>
                            ))}
                        </div>
                        {DAY_NAMES.map((name, i) => {
                            const wd = i + 1;
                            const h = hours.find((x) => x.weekday === wd);
                            const bands = activeRates.filter((r) => r.duration_minutes === duration && r.weekdays.includes(wd));
                            return (
                                <div key={wd} className="flex items-center gap-2">
                                    <span className="text-muted-foreground w-10 shrink-0 text-xs font-semibold">{name.slice(0, 3)}</span>
                                    <div className="bg-muted/60 relative h-9 flex-1 overflow-hidden rounded-lg">
                                        {ticks.map((t) => (
                                            <span
                                                key={t}
                                                className="bg-border absolute inset-y-0 w-px"
                                                style={{ left: `${((t - dayStart) / span) * 100}%` }}
                                            />
                                        ))}
                                        {h?.closed && (
                                            <span className="text-muted-foreground absolute inset-0 flex items-center justify-center text-xs font-medium">
                                                Cerrado
                                            </span>
                                        )}
                                        {!h?.closed &&
                                            bands.map((r) => {
                                                const left = ((toMinutes(r.starts_at) - dayStart) / span) * 100;
                                                const width = ((toMinutes(r.ends_at) - toMinutes(r.starts_at)) / span) * 100;
                                                return (
                                                    <button
                                                        type="button"
                                                        key={r.id}
                                                        onClick={() => setEditing(r)}
                                                        title={`${r.name} · ${r.court} · ${r.starts_at}–${r.ends_at} · ${clp(r.price)}`}
                                                        className={cn(
                                                            'absolute inset-y-1 flex items-center justify-center overflow-hidden rounded-md px-1.5 text-[11px] font-bold text-white shadow-sm transition hover:brightness-110',
                                                            colorOf.get(r.id),
                                                            r.court_id &&
                                                                'bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgb(255_255_255/0.15)_6px,rgb(255_255_255/0.15)_12px)]',
                                                        )}
                                                        style={{ left: `${left}%`, width: `${width}%` }}
                                                    >
                                                        <span className="truncate">
                                                            {r.name} · {clpShort(r.price)}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                    </div>
                                </div>
                            );
                        })}
                        <p className="text-muted-foreground pt-2 text-xs">
                            Toca una franja para editarla. Las franjas rayadas aplican solo a una cancha.
                        </p>
                    </div>
                )}
            </div>

            {/* Tabla */}
            <div className="bg-card mt-6 overflow-hidden rounded-2xl border">
                <div className="flex items-center justify-between border-b px-5 py-4">
                    <h2 className="font-bold">Tarifas</h2>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setPresets(true)}>
                            Tarifas típicas
                        </Button>
                        <Button size="sm" onClick={() => setEditing('new')}>
                            <Plus /> Nueva tarifa
                        </Button>
                    </div>
                </div>
                {rates.length === 0 ? (
                    <EmptyState
                        icon={Tag}
                        title="Sin tarifas"
                        description="Sin tarifas no se puede calcular el precio de una reserva."
                        className="m-5"
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="tabular w-full min-w-[720px] text-sm">
                            <thead>
                                <tr className="bg-muted/40 text-muted-foreground border-b text-left text-[11px] tracking-wide uppercase">
                                    <th className="px-5 py-2.5">Tarifa</th>
                                    <th className="px-3 py-2.5">Días</th>
                                    <th className="px-3 py-2.5">Horario</th>
                                    <th className="px-3 py-2.5 text-right">Precio</th>
                                    <th className="px-3 py-2.5 text-right">Socio</th>
                                    <th className="px-3 py-2.5">Vigencia</th>
                                    <th className="px-5 py-2.5" />
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rates.map((r) => (
                                    <tr key={r.id} className={cn('hover:bg-muted/30', !r.active && 'text-muted-foreground')}>
                                        <td className="px-5 py-3">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={cn(
                                                        'size-2.5 shrink-0 rounded-full',
                                                        r.active ? colorOf.get(r.id) : 'bg-muted-foreground/30',
                                                    )}
                                                />
                                                <div>
                                                    <div className="text-foreground font-semibold">{r.name}</div>
                                                    <div className="text-muted-foreground text-xs">
                                                        {r.court === 'Todas' ? 'Todas las canchas' : r.court} · {r.duration_minutes} min
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-3 py-3">
                                            <div className="flex gap-0.5">
                                                {DAYS.map((d, i) => (
                                                    <span
                                                        key={i}
                                                        className={cn(
                                                            'flex size-5 items-center justify-center rounded text-[10px] font-bold',
                                                            r.weekdays.includes(i + 1)
                                                                ? 'bg-court dark:bg-primary text-white'
                                                                : 'bg-muted text-muted-foreground/50',
                                                        )}
                                                    >
                                                        {d}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="px-3 py-3 whitespace-nowrap">
                                            {r.starts_at}–{r.ends_at}
                                        </td>
                                        <td className="text-foreground px-3 py-3 text-right font-semibold">{clp(r.price)}</td>
                                        <td className="px-3 py-3 text-right">{r.member_price !== null ? clp(r.member_price) : '—'}</td>
                                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                                            {!r.active ? (
                                                <EnumBadge tone="gray">Inactiva</EnumBadge>
                                            ) : r.valid_from || r.valid_until ? (
                                                <>
                                                    {r.valid_from ?? '…'} → {r.valid_until ?? '…'}
                                                </>
                                            ) : (
                                                <EnumBadge tone="success">Siempre</EnumBadge>
                                            )}
                                        </td>
                                        <td className="px-5 py-3">
                                            <div className="flex justify-end gap-1">
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="size-8"
                                                    onClick={() => setEditing(r)}
                                                    aria-label="Editar"
                                                >
                                                    <Pencil />
                                                </Button>
                                                {r.active && (
                                                    <ConfirmAction
                                                        size="icon"
                                                        variant="ghost"
                                                        className="text-destructive hover:text-destructive size-8"
                                                        aria-label="Desactivar"
                                                        title={`¿Desactivar la tarifa «${r.name}»?`}
                                                        description="Deja de aplicarse desde hoy. Se conserva para que los reportes antiguos no cambien."
                                                        href={route('admin.rates.destroy', r.id)}
                                                        method="delete"
                                                        confirmLabel="Desactivar"
                                                        destructive
                                                    >
                                                        <Trash2 />
                                                    </ConfirmAction>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {editing && <RateDialog rate={editing === 'new' ? null : editing} courts={courts} onClose={() => setEditing(null)} />}
            <RatePresetsDialog open={presets} onClose={() => setPresets(false)} />
        </>
    );
}

function RateDialog({ rate, courts, onClose }: { rate: RateRow | null; courts: Court[]; onClose: () => void }) {
    const form = useForm({
        name: rate?.name ?? '',
        court_id: rate?.court_id ? String(rate.court_id) : '',
        weekdays: rate?.weekdays ?? [1, 2, 3, 4, 5],
        starts_at: rate?.starts_at ?? '08:00',
        ends_at: rate?.ends_at ?? '17:00',
        duration_minutes: rate?.duration_minutes ?? 90,
        price: (rate?.price ?? '') as number | '',
        member_price: (rate?.member_price ?? '') as number | '',
        valid_from: rate?.valid_from ?? '',
        valid_until: rate?.valid_until ?? '',
        active: rate?.active ?? true,
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            court_id: d.court_id ? Number(d.court_id) : null,
            member_price: d.member_price === '' ? null : d.member_price,
            valid_from: d.valid_from || null,
            valid_until: d.valid_until || null,
        }));
        const opts = { preserveScroll: true, onSuccess: onClose };
        if (rate) form.put(route('admin.rates.update', rate.id), opts);
        else form.post(route('admin.rates.store'), opts);
    };

    const toggleDay = (d: number) => {
        const cur = form.data.weekdays;
        form.setData('weekdays', cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort());
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle>{rate ? `Editar tarifa «${rate.name}»` : 'Nueva tarifa'}</DialogTitle>
                        <DialogDescription>Se aplica a las reservas que comienzan dentro de la franja horaria.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Nombre" error={form.errors.name}>
                            <Input
                                value={form.data.name}
                                onChange={(e) => form.setData('name', e.target.value)}
                                placeholder="Horario punta"
                                autoFocus
                            />
                        </Field>
                        <Field label="Cancha" error={form.errors.court_id}>
                            <NativeSelect value={form.data.court_id} onChange={(e) => form.setData('court_id', e.target.value)}>
                                <option value="">Todas las canchas</option>
                                {courts.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>
                    <Field label="Días" error={form.errors.weekdays}>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {DAYS.map((d, i) => {
                                const on = form.data.weekdays.includes(i + 1);
                                return (
                                    <button
                                        type="button"
                                        key={i}
                                        title={DAY_NAMES[i]}
                                        onClick={() => toggleDay(i + 1)}
                                        className={cn(
                                            'font-display size-10 rounded-full border-2 text-sm font-bold transition',
                                            on
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'text-muted-foreground hover:border-primary/40',
                                        )}
                                    >
                                        {d}
                                    </button>
                                );
                            })}
                            <span className="ml-1 flex gap-1 text-xs">
                                <button
                                    type="button"
                                    className="text-primary hover:bg-primary/10 rounded-md px-2 py-1"
                                    onClick={() => form.setData('weekdays', [1, 2, 3, 4, 5])}
                                >
                                    L a V
                                </button>
                                <button
                                    type="button"
                                    className="text-primary hover:bg-primary/10 rounded-md px-2 py-1"
                                    onClick={() => form.setData('weekdays', [6, 7])}
                                >
                                    Fin de semana
                                </button>
                            </span>
                        </div>
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Desde" error={form.errors.starts_at}>
                            <Input type="time" step={1800} value={form.data.starts_at} onChange={(e) => form.setData('starts_at', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={form.errors.ends_at}>
                            <Input type="time" step={1800} value={form.data.ends_at} onChange={(e) => form.setData('ends_at', e.target.value)} />
                        </Field>
                    </div>
                    <Field label="Duración de la reserva" error={form.errors.duration_minutes}>
                        <Segmented
                            value={form.data.duration_minutes}
                            onChange={(v) => form.setData('duration_minutes', v)}
                            options={[60, 90, 120].map((d) => ({ value: d, label: `${d} min` }))}
                            className="w-full"
                        />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Precio" error={form.errors.price}>
                            <MoneyInput value={form.data.price} onChange={(v) => form.setData('price', v)} />
                        </Field>
                        <Field
                            label={
                                <span className="inline-flex items-center gap-1">
                                    <Star className="size-3 fill-amber-400 text-amber-400" /> Precio socio
                                </span>
                            }
                            hint="Vacío = mismo precio"
                            error={form.errors.member_price}
                        >
                            <MoneyInput value={form.data.member_price} onChange={(v) => form.setData('member_price', v)} />
                        </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Vigente desde" error={form.errors.valid_from}>
                            <Input type="date" value={form.data.valid_from} onChange={(e) => form.setData('valid_from', e.target.value)} />
                        </Field>
                        <Field label="Vigente hasta" error={form.errors.valid_until}>
                            <Input type="date" value={form.data.valid_until} onChange={(e) => form.setData('valid_until', e.target.value)} />
                        </Field>
                    </div>
                    <SwitchRow
                        label="Tarifa activa"
                        hint={weekdaysLabel(form.data.weekdays)}
                        checked={form.data.active}
                        onChange={(v) => form.setData('active', v)}
                    />
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <Save /> {rate ? 'Guardar' : 'Crear tarifa'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/* ───────────────────────────── Horario ───────────────────────────── */

function HoursTab({ hours }: { hours: HourRow[] }) {
    const form = useForm({ hours: hours.map((h) => ({ weekday: h.weekday, closed: h.closed, opens_at: h.opens_at, closes_at: h.closes_at })) });

    const update = (i: number, patch: Partial<(typeof form.data.hours)[number]>) => {
        form.setData(
            'hours',
            form.data.hours.map((h, j) => (j === i ? { ...h, ...patch } : h)),
        );
    };

    const copyToAll = (i: number) => {
        const src = form.data.hours[i];
        form.setData(
            'hours',
            form.data.hours.map((h) => ({ ...h, closed: src.closed, opens_at: src.opens_at, closes_at: src.closes_at })),
        );
    };

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                form.put(route('admin.hours.update'), { preserveScroll: true });
            }}
            className="bg-card max-w-3xl rounded-2xl border"
        >
            <div className="border-b px-5 py-4">
                <h2 className="font-bold">Horario de atención</h2>
                <p className="text-muted-foreground text-sm">Fuera de este horario no se puede reservar. Para feriados usa «Días especiales».</p>
            </div>
            <ul className="divide-y">
                {form.data.hours.map((h, i) => {
                    const hours = h.closed ? 0 : Math.max(0, toMinutes(h.closes_at) - toMinutes(h.opens_at)) / 60;
                    return (
                        <li key={h.weekday} className="flex flex-wrap items-center gap-3 px-5 py-3 sm:flex-nowrap">
                            <div className="w-28 font-semibold">{DAY_NAMES[h.weekday - 1]}</div>
                            <label className="flex items-center gap-2 text-sm">
                                <Switch checked={!h.closed} onCheckedChange={(v) => update(i, { closed: !v })} />
                                <span className={cn('w-16', h.closed ? 'text-muted-foreground' : 'font-medium text-emerald-600')}>
                                    {h.closed ? 'Cerrado' : 'Abierto'}
                                </span>
                            </label>
                            <div className={cn('flex flex-1 items-center gap-2', h.closed && 'pointer-events-none opacity-40')}>
                                <Input
                                    type="time"
                                    step={1800}
                                    value={h.opens_at}
                                    onChange={(e) => update(i, { opens_at: e.target.value })}
                                    className="w-28"
                                />
                                <span className="text-muted-foreground">a</span>
                                <Input
                                    type="time"
                                    step={1800}
                                    value={h.closes_at}
                                    onChange={(e) => update(i, { closes_at: e.target.value })}
                                    className="w-28"
                                />
                                <span className="tabular text-muted-foreground hidden text-xs sm:inline">{hours ? `${hours} h` : ''}</span>
                            </div>
                            <button type="button" onClick={() => copyToAll(i)} className="text-primary text-xs font-medium hover:underline">
                                Copiar a todos
                            </button>
                        </li>
                    );
                })}
            </ul>
            <div className="flex justify-end border-t px-5 py-4">
                <Button type="submit" disabled={form.processing || !form.isDirty}>
                    <Save /> Guardar horario
                </Button>
            </div>
        </form>
    );
}

/* ───────────────────────────── Días especiales ───────────────────────────── */

function SpecialDaysTab({ days }: { days: SpecialDay[] }) {
    const [open, setOpen] = useState(false);
    const form = useForm({ date: '', name: '', closed: true as boolean, opens_at: '10:00', closes_at: '18:00' });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, opens_at: d.closed ? null : d.opens_at, closes_at: d.closed ? null : d.closes_at }));
        form.post(route('admin.special-days.store'), {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                setOpen(false);
            },
        });
    };

    return (
        <div className="max-w-3xl">
            <SectionTitle
                action={
                    <Button size="sm" onClick={() => setOpen(true)}>
                        <Plus /> Agregar día
                    </Button>
                }
            >
                Feriados y horarios especiales
            </SectionTitle>
            {days.length === 0 ? (
                <EmptyState
                    icon={CalendarClock}
                    title="Sin días especiales"
                    description="Agrega feriados, cierres por evento o días con horario distinto."
                />
            ) : (
                <ul className="space-y-2">
                    {days.map((d) => {
                        const dt = new Date(d.date + 'T12:00:00');
                        return (
                            <li key={d.id} className="bg-card flex items-center gap-4 rounded-2xl border p-3 pr-4">
                                <div
                                    className={cn(
                                        'flex size-14 shrink-0 flex-col items-center justify-center rounded-xl',
                                        d.closed ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'bg-primary/10 text-primary',
                                    )}
                                >
                                    <span className="text-[10px] font-bold uppercase">
                                        {new Intl.DateTimeFormat('es-CL', { month: 'short' }).format(dt)}
                                    </span>
                                    <span className="font-display text-xl leading-none font-bold">{dt.getDate()}</span>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="truncate font-semibold">{d.name || 'Día especial'}</div>
                                    <div className="text-muted-foreground text-sm capitalize">{d.label}</div>
                                </div>
                                {d.closed ? (
                                    <EnumBadge tone="danger">Cerrado</EnumBadge>
                                ) : (
                                    <EnumBadge tone="info">
                                        {d.opens_at}–{d.closes_at}
                                    </EnumBadge>
                                )}
                                <ConfirmAction
                                    size="icon"
                                    variant="ghost"
                                    className="text-muted-foreground hover:text-destructive size-8"
                                    aria-label="Eliminar"
                                    title="¿Eliminar este día especial?"
                                    description="Ese día vuelve a regirse por el horario normal."
                                    href={route('admin.special-days.destroy', d.id)}
                                    method="delete"
                                    confirmLabel="Eliminar"
                                    destructive
                                >
                                    <Trash2 />
                                </ConfirmAction>
                            </li>
                        );
                    })}
                </ul>
            )}

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <form onSubmit={submit} className="grid gap-4">
                        <DialogHeader>
                            <DialogTitle>Nuevo día especial</DialogTitle>
                            <DialogDescription>Reemplaza el horario normal de ese día.</DialogDescription>
                        </DialogHeader>
                        <Field label="Fecha" error={form.errors.date}>
                            <Input type="date" value={form.data.date} onChange={(e) => form.setData('date', e.target.value)} required />
                        </Field>
                        <Field label="Motivo" error={form.errors.name}>
                            <Input value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} placeholder="Ej.: Fiestas Patrias" />
                        </Field>
                        <SwitchRow label="El club está cerrado" checked={form.data.closed} onChange={(v) => form.setData('closed', v)} />
                        {!form.data.closed && (
                            <div className="grid grid-cols-2 gap-3">
                                <Field label="Abre" error={form.errors.opens_at}>
                                    <Input
                                        type="time"
                                        step={1800}
                                        value={form.data.opens_at}
                                        onChange={(e) => form.setData('opens_at', e.target.value)}
                                    />
                                </Field>
                                <Field label="Cierra" error={form.errors.closes_at}>
                                    <Input
                                        type="time"
                                        step={1800}
                                        value={form.data.closes_at}
                                        onChange={(e) => form.setData('closes_at', e.target.value)}
                                    />
                                </Field>
                            </div>
                        )}
                        <DialogFooter className="gap-2">
                            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={form.processing}>
                                <Sparkles /> Guardar día
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

/** Crea de una vez las tres tarifas típicas: AM y PM de lunes a viernes, y fin de semana. */
function RatePresetsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const form = useForm({
        opens: '08:00',
        split: '18:00',
        closes: '23:00',
        duration_minutes: 90,
        am_price: '' as number | '',
        pm_price: '' as number | '',
        weekend_price: '' as number | '',
    });
    const { data, setData, errors, processing } = form;
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Tarifas típicas</DialogTitle>
                    <DialogDescription>
                        Crea de una vez tres tarifas: AM y PM de lunes a viernes, y fin de semana. Si cobras lo mismo siempre, pon el mismo precio en
                        las tres. Después puedes editarlas una por una.
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(route('admin.rates.presets'), { preserveScroll: true, onSuccess: () => onClose() });
                    }}
                >
                    <div className="grid grid-cols-3 gap-3">
                        <Field label="Abre" error={errors.opens}>
                            <Input type="time" value={data.opens} onChange={(e) => setData('opens', e.target.value)} />
                        </Field>
                        <Field label="Cambio a PM" error={errors.split}>
                            <Input type="time" value={data.split} onChange={(e) => setData('split', e.target.value)} />
                        </Field>
                        <Field label="Cierra" error={errors.closes}>
                            <Input type="time" value={data.closes} onChange={(e) => setData('closes', e.target.value)} />
                        </Field>
                    </div>
                    <Field label="Duración de la reserva" error={errors.duration_minutes}>
                        <NativeSelect value={data.duration_minutes} onChange={(e) => setData('duration_minutes', Number(e.target.value))}>
                            <option value={60}>60 minutos</option>
                            <option value={90}>90 minutos</option>
                            <option value={120}>120 minutos</option>
                        </NativeSelect>
                    </Field>
                    <div className="grid grid-cols-3 gap-3">
                        <Field label="Precio AM" error={errors.am_price}>
                            <MoneyInput value={data.am_price} onChange={(v) => setData('am_price', v)} />
                        </Field>
                        <Field label="Precio PM" error={errors.pm_price}>
                            <MoneyInput value={data.pm_price} onChange={(v) => setData('pm_price', v)} />
                        </Field>
                        <Field label="Fin de semana" error={errors.weekend_price}>
                            <MoneyInput value={data.weekend_price} onChange={(v) => setData('weekend_price', v)} />
                        </Field>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={processing}>
                            Crear las tres tarifas
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
