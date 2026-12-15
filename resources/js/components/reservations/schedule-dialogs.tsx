import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useCan } from '@/layouts/admin-layout';
import { addDaysIso, dateLabel, fromMinutes, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Court, CourtBlockData, SharedData } from '@/types';
import { useForm } from '@inertiajs/react';
import { Loader2, Lock, Repeat, Trash2, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isoWeekday, sendAction, WEEKDAYS } from './http';

export const BLOCK_REASONS = [
    { value: 'maintenance', label: 'Mantención' },
    { value: 'event', label: 'Evento privado' },
    { value: 'class', label: 'Clase fija' },
    { value: 'other', label: 'Otro' },
];

const closeUnlessError = (close: () => void) => (page: { props: unknown }) => {
    if (!(page.props as SharedData).flash?.error) close();
};

/** Bloquear una o varias canchas en un rango de fecha y hora. */
export function BlockDialog({
    open,
    onOpenChange,
    courts,
    date,
    from,
    to,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    courts: Court[];
    date: string;
    from: string;
    to: string;
}) {
    const form = useForm({ court_ids: [] as number[], starts_at: '', ends_at: '', reason: 'maintenance', notes: '' });
    useEffect(() => {
        if (open) {
            form.clearErrors();
            form.setData({
                court_ids: courts.map((c) => c.id),
                starts_at: `${date}T${from}`,
                ends_at: `${date}T${to}`,
                reason: 'maintenance',
                notes: '',
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    const toggle = (id: number) =>
        form.setData('court_ids', form.data.court_ids.includes(id) ? form.data.court_ids.filter((x) => x !== id) : [...form.data.court_ids, id]);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, starts_at: d.starts_at.replace('T', ' '), ends_at: d.ends_at.replace('T', ' ') }));
        form.post(route('admin.blocks.store'), { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Lock className="text-muted-foreground size-5" /> Bloquear cancha
                        </DialogTitle>
                        <DialogDescription>Durante el bloqueo nadie puede reservar, ni en recepción ni en línea.</DialogDescription>
                    </DialogHeader>
                    <Field label="Canchas" error={form.errors.court_ids}>
                        <div className="flex flex-wrap gap-2">
                            {courts.map((c) => {
                                const on = form.data.court_ids.includes(c.id);
                                return (
                                    <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => toggle(c.id)}
                                        className={cn(
                                            'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition',
                                            on ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-accent',
                                        )}
                                    >
                                        <Checkbox checked={on} tabIndex={-1} className="pointer-events-none" />
                                        {c.name}
                                    </button>
                                );
                            })}
                        </div>
                    </Field>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="Desde" error={form.errors.starts_at}>
                            <Input type="datetime-local" value={form.data.starts_at} onChange={(e) => form.setData('starts_at', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={form.errors.ends_at}>
                            <Input type="datetime-local" value={form.data.ends_at} onChange={(e) => form.setData('ends_at', e.target.value)} />
                        </Field>
                    </div>
                    <Field label="Motivo" error={form.errors.reason}>
                        <NativeSelect value={form.data.reason} onChange={(e) => form.setData('reason', e.target.value)}>
                            {BLOCK_REASONS.map((r) => (
                                <option key={r.value} value={r.value}>
                                    {r.label}
                                </option>
                            ))}
                        </NativeSelect>
                    </Field>
                    <Field label="Notas" error={form.errors.notes}>
                        <Textarea
                            rows={2}
                            value={form.data.notes}
                            onChange={(e) => form.setData('notes', e.target.value)}
                            placeholder="Ej.: cambio de malla"
                        />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || form.data.court_ids.length === 0}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Bloquear
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Tarjeta de bloqueo en la grilla con un popover para ver y eliminar. */
export function BlockCard({ block, style, label }: { block: CourtBlockData; style: React.CSSProperties; label: string }) {
    const [confirm, setConfirm] = useState(false);
    const [busy, setBusy] = useState(false);
    const canManage = useCan()('reservations.manage');
    const isTournament = !!block.tournament_id;
    return (
        <Popover onOpenChange={() => setConfirm(false)}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    style={style}
                    className="absolute inset-x-1 z-10 flex flex-col overflow-hidden rounded-lg border border-slate-300 bg-[repeating-linear-gradient(135deg,var(--muted)_0_8px,transparent_8px_16px)] px-2 py-1.5 text-left text-slate-600 transition hover:border-slate-400 dark:border-slate-600 dark:text-slate-300"
                >
                    <span className="flex items-center gap-1 text-[11px] font-bold tracking-wide uppercase">
                        {isTournament ? <Trophy className="size-3" /> : <Lock className="size-3" />}
                        {block.reason.label}
                    </span>
                    <span className="tabular text-[11px]">{label}</span>
                    {block.notes && <span className="truncate text-[11px] opacity-80">{block.notes}</span>}
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-72" align="start">
                <div className="flex items-center justify-between gap-2">
                    <EnumBadge value={block.reason} />
                    <span className="tabular text-muted-foreground text-xs">{label}</span>
                </div>
                {block.notes && <p className="mt-2 text-sm">{block.notes}</p>}
                {isTournament ? (
                    <p className="text-muted-foreground mt-3 text-xs">Este bloqueo es de un torneo; se cambia desde la programación del torneo.</p>
                ) : !canManage ? null : confirm ? (
                    <div className="mt-3 flex gap-2">
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirm(false)}>
                            Volver
                        </Button>
                        <Button
                            size="sm"
                            variant="destructive"
                            className="flex-1"
                            disabled={busy}
                            onClick={() => {
                                setBusy(true);
                                sendAction('delete', route('admin.blocks.destroy', block.id), {}, { onFinish: () => setBusy(false) });
                            }}
                        >
                            {busy && <Loader2 className="animate-spin" />}
                            Sí, eliminar
                        </Button>
                    </div>
                ) : (
                    <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive mt-3 w-full"
                        onClick={() => setConfirm(true)}
                    >
                        <Trash2 /> Eliminar bloqueo
                    </Button>
                )}
            </PopoverContent>
        </Popover>
    );
}

/** Turno fijo semanal: crea una reserva por semana entre dos fechas. */
export function SeriesDialog({
    open,
    onOpenChange,
    courts,
    date,
    times,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    courts: Court[];
    date: string;
    times: string[];
}) {
    const [player, setPlayer] = useState<FoundPlayer | null>(null);
    const [guest, setGuest] = useState(false);
    const form = useForm({
        court_id: 0,
        weekday: 1,
        start_time: '',
        minutes: 90,
        starts_on: '',
        ends_on: '',
        guest_name: '',
        price: '' as number | '',
        notes: '',
    });
    useEffect(() => {
        if (open) {
            form.clearErrors();
            setPlayer(null);
            setGuest(false);
            form.setData({
                court_id: courts[0]?.id ?? 0,
                weekday: isoWeekday(date),
                start_time: times.find((t) => t >= '19:00') ?? times[0] ?? '19:00',
                minutes: 90,
                starts_on: date,
                ends_on: addDaysIso(date, 7 * 12),
                guest_name: '',
                price: '',
                notes: '',
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    const d = form.data;
    const errors = form.errors as Record<string, string | undefined>;
    const court = courts.find((c) => c.id === d.court_id);
    const durations = court?.durations?.length ? court.durations : [60, 90, 120];
    const weeks =
        d.starts_on && d.ends_on
            ? Math.max(Math.floor((new Date(d.ends_on).getTime() - new Date(d.starts_on).getTime()) / (7 * 86400000)) + 1, 0)
            : 0;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((x) => ({
            ...x,
            user_id: guest ? null : (player?.id ?? null),
            guest_name: guest ? x.guest_name : null,
            price: x.price === '' ? null : x.price,
            notes: x.notes || null,
        }));
        form.post(route('admin.series.store'), { preserveScroll: true, preserveState: true, onSuccess: closeUnlessError(() => onOpenChange(false)) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Repeat className="text-muted-foreground size-5" /> Turno fijo
                        </DialogTitle>
                        <DialogDescription>Reserva la misma cancha y hora todas las semanas. Las fechas que choquen se saltan.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Cancha" error={form.errors.court_id}>
                            <NativeSelect value={d.court_id} onChange={(e) => form.setData('court_id', Number(e.target.value))}>
                                {courts.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Día" error={form.errors.weekday}>
                            <NativeSelect value={d.weekday} onChange={(e) => form.setData('weekday', Number(e.target.value))}>
                                {WEEKDAYS.map((w, i) => (
                                    <option key={w} value={i + 1}>
                                        {w}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Hora" error={form.errors.start_time}>
                            <NativeSelect value={d.start_time} onChange={(e) => form.setData('start_time', e.target.value)}>
                                {(times.includes(d.start_time) || !d.start_time ? times : [d.start_time, ...times]).map((t) => (
                                    <option key={t} value={t}>
                                        {t}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Duración" error={form.errors.minutes}>
                            <NativeSelect value={d.minutes} onChange={(e) => form.setData('minutes', Number(e.target.value))}>
                                {durations.map((m) => (
                                    <option key={m} value={m}>
                                        {m} min{d.start_time && ` · hasta ${fromMinutes((toMinutes(d.start_time) + m) % 1440)}`}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Desde" error={form.errors.starts_on}>
                            <Input type="date" value={d.starts_on} onChange={(e) => form.setData('starts_on', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={form.errors.ends_on} hint={weeks > 0 ? `${weeks} semanas` : undefined}>
                            <Input type="date" value={d.ends_on} onChange={(e) => form.setData('ends_on', e.target.value)} />
                        </Field>
                    </div>
                    <div className="grid gap-2">
                        <div className="flex items-center justify-between">
                            <span className="text-[13px] font-medium">Titular</span>
                            <button type="button" onClick={() => setGuest((v) => !v)} className="text-primary text-xs font-semibold">
                                {guest ? 'Elegir jugador del club' : 'Es un invitado'}
                            </button>
                        </div>
                        {guest ? (
                            <Input
                                placeholder="Nombre del titular"
                                value={d.guest_name}
                                onChange={(e) => form.setData('guest_name', e.target.value)}
                            />
                        ) : (
                            <PlayerSearch value={player} onChange={setPlayer} />
                        )}
                        {(errors.user_id || form.errors.guest_name) && (
                            <p className="text-destructive text-sm">{errors.user_id || form.errors.guest_name}</p>
                        )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Precio por turno" hint="Vacío: según tarifa." error={form.errors.price}>
                            <MoneyInput value={d.price} onChange={(v) => form.setData('price', v)} />
                        </Field>
                        <Field label="Notas" error={form.errors.notes}>
                            <Input value={d.notes} onChange={(e) => form.setData('notes', e.target.value)} />
                        </Field>
                    </div>
                    {d.starts_on && (
                        <p className="bg-muted text-muted-foreground rounded-xl px-3 py-2 text-xs">
                            Todos los {WEEKDAYS[d.weekday - 1]?.toLowerCase()} a las {d.start_time} en {court?.name}, desde el{' '}
                            {dateLabel(d.starts_on, { day: 'numeric', month: 'long' })}
                            {d.ends_on && ` hasta el ${dateLabel(d.ends_on, { day: 'numeric', month: 'long', year: 'numeric' })}`}.
                        </p>
                    )}
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || (guest ? !d.guest_name.trim() : !player)}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Crear turno fijo
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
