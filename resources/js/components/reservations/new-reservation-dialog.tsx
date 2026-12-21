import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useCan } from '@/layouts/admin-layout';
import { clp, dateLabel, fromMinutes, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Court, Option, SharedData } from '@/types';
import { useForm } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, ChevronDown, GraduationCap, Loader2, Star, User, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { dateForTime, getJson, postJson } from './http';
import { MethodPicker } from './method-picker';

type Quote = { price: number; rate: string | null; prorated_from?: number | null; member: boolean; available: boolean };

/** Horario elegido en la grilla. `date` es la fecha real (el día siguiente para los horarios pasada la medianoche). */
export type SlotPick = { courtId: number; time: string; date?: string } | null;

export function NewReservationDialog({
    pick,
    onClose,
    date,
    courts,
    coaches,
    methods,
    times,
}: {
    pick: SlotPick;
    onClose: () => void;
    date: string;
    courts: Court[];
    coaches: { id: number; name: string }[];
    methods: Option[];
    times: string[];
}) {
    const open = pick !== null;
    const can = useCan();
    const canCollect = can('payments.collect');
    const canPrice = can('reservations.discount');
    const [player, setPlayer] = useState<FoundPlayer | null>(null);
    const [mode, setMode] = useState<'player' | 'guest'>('player');
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);
    const [quote, setQuote] = useState<Quote | null>(null);
    const [quoting, setQuoting] = useState(false);
    const [more, setMore] = useState(false);
    const [mates, setMates] = useState<Mate[]>(EMPTY_MATES);

    const form = useForm({
        court_id: 0,
        time: '',
        minutes: 90,
        guest_name: '',
        guest_phone: '',
        coach_id: '' as number | '',
        discount: '' as number | '',
        discount_reason: '',
        price: '' as number | '',
        notes: '',
        pay_amount: '' as number | '',
        pay_method: 'cash',
    });
    const d = form.data;
    const errors = form.errors as Record<string, string | undefined>;
    const court = courts.find((c) => c.id === d.court_id);
    // Fecha real del inicio: pasada la medianoche es el día siguiente.
    const startDate = dateForTime(date, times, d.time, pick?.date ?? date);
    const durations = court?.durations?.length ? court.durations : [60, 90, 120];

    // Al abrir con un horario nuevo, reinicia el formulario.
    useEffect(() => {
        if (!pick) return;
        const c = courts.find((x) => x.id === pick.courtId);
        const durs = c?.durations?.length ? c.durations : [60, 90, 120];
        form.reset();
        form.clearErrors();
        form.setData((prev) => ({
            ...prev,
            court_id: pick.courtId,
            time: pick.time,
            minutes: durs.includes(90) ? 90 : durs[0],
            pay_method: methods[0]?.value ?? 'cash',
        }));
        setPlayer(null);
        setMode('player');
        setMore(false);
        setMates(EMPTY_MATES);
        setCreateError(null);
        setQuote(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pick]);

    // Cotización en vivo.
    useEffect(() => {
        if (!open || !d.court_id || !d.time) return;
        let alive = true;
        setQuoting(true);
        const t = window.setTimeout(() => {
            getJson<Quote>(
                route('admin.reservations.quote', {
                    court_id: d.court_id,
                    starts_at: `${startDate} ${d.time}`,
                    minutes: d.minutes,
                    user_id: player?.id ?? undefined,
                }),
            )
                .then((q) => alive && setQuote(q))
                .catch(() => alive && setQuote(null))
                .finally(() => alive && setQuoting(false));
        }, 150);
        return () => {
            alive = false;
            window.clearTimeout(t);
        };
    }, [open, d.court_id, d.time, d.minutes, player?.id, startDate]);

    const base = d.price !== '' ? d.price : (quote?.price ?? 0);
    const total = Math.max(base - (d.discount || 0), 0);
    const endLabel = d.time ? fromMinutes((toMinutes(d.time) + d.minutes) % 1440) : '';

    const quickCreate = async (name: string) => {
        setCreating(true);
        setCreateError(null);
        try {
            const u = await postJson<FoundPlayer>(route('admin.members.store'), { name, roles: ['jugador'] });
            setPlayer(u);
        } catch (e) {
            setCreateError((e as Error).message);
        } finally {
            setCreating(false);
        }
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((data) => ({
            court_id: data.court_id,
            starts_at: `${startDate} ${data.time}`,
            minutes: data.minutes,
            user_id: mode === 'player' ? (player?.id ?? null) : null,
            guest_name: mode === 'guest' ? data.guest_name : null,
            guest_phone: mode === 'guest' ? data.guest_phone : null,
            coach_id: data.coach_id || null,
            discount: data.discount || null,
            discount_reason: data.discount_reason || null,
            price: data.price === '' ? null : data.price,
            notes: data.notes || null,
            participants: data.coach_id
                ? []
                : mates.filter((m) => m.player || m.guest).map((m) => (m.player ? { user_id: m.player.id } : { name: m.guest })),
            pay_amount: canCollect ? data.pay_amount || null : null,
            pay_method: canCollect && data.pay_amount ? data.pay_method : null,
        }));
        form.post(route('admin.reservations.store'), {
            preserveScroll: true,
            preserveState: true,
            onSuccess: (page) => {
                if (!(page.props as unknown as SharedData).flash?.error) onClose();
            },
        });
    };

    const timeOptions = useMemo(() => (d.time && !times.includes(d.time) ? [d.time, ...times] : times), [times, d.time]);

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:max-w-xl [&>button:last-child]:text-white">
                <form onSubmit={submit}>
                    <DialogHeader className="bg-court-pattern bg-court border-b px-6 py-5 text-left text-white">
                        <DialogTitle className="font-display text-xl">Nueva reserva</DialogTitle>
                        <DialogDescription className="text-white/70">
                            {dateLabel(startDate, { weekday: 'long', day: 'numeric', month: 'long' })}
                            {d.time && ` · ${d.time} a ${endLabel}`}
                            {court && ` · ${court.name}`}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-5 px-6 py-5">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            <Field label="Cancha" error={form.errors.court_id} className="col-span-2 sm:col-span-1">
                                <NativeSelect value={d.court_id} onChange={(e) => form.setData('court_id', Number(e.target.value))}>
                                    {courts.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                            <Field label="Inicio" error={errors.starts_at}>
                                <NativeSelect value={d.time} onChange={(e) => form.setData('time', e.target.value)}>
                                    {timeOptions.map((t) => (
                                        <option key={t} value={t}>
                                            {t}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                            <Field label="Duración" error={form.errors.minutes}>
                                <div className="bg-muted/40 flex h-10 gap-1 rounded-md border p-1">
                                    {durations.map((m) => (
                                        <button
                                            key={m}
                                            type="button"
                                            onClick={() => form.setData('minutes', m)}
                                            className={cn(
                                                'tabular flex-1 rounded text-xs font-semibold transition',
                                                d.minutes === m
                                                    ? 'bg-background text-foreground shadow-sm'
                                                    : 'text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            {m}′
                                        </button>
                                    ))}
                                </div>
                            </Field>
                        </div>

                        {/* Titular */}
                        <div className="grid gap-2">
                            <div className="flex items-center justify-between">
                                <span className="text-[13px] font-medium">Titular</span>
                                <div className="bg-muted flex rounded-full p-0.5 text-xs font-semibold">
                                    {(
                                        [
                                            ['player', 'Jugador del club', User],
                                            ['guest', 'Invitado', UserRound],
                                        ] as const
                                    ).map(([v, label, Icon]) => (
                                        <button
                                            key={v}
                                            type="button"
                                            onClick={() => setMode(v)}
                                            className={cn(
                                                'flex items-center gap-1 rounded-full px-3 py-1 transition',
                                                mode === v ? 'bg-background shadow-sm' : 'text-muted-foreground',
                                            )}
                                        >
                                            <Icon className="size-3.5" />
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {mode === 'player' ? (
                                <>
                                    <PlayerSearch
                                        value={player}
                                        onChange={setPlayer}
                                        onGuest={(name) => {
                                            form.setData('guest_name', name);
                                            setMode('guest');
                                        }}
                                        onCreate={quickCreate}
                                        placeholder="Nombre, teléfono o RUT…"
                                    />
                                    {creating && (
                                        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                                            <Loader2 className="size-3 animate-spin" /> Registrando jugador…
                                        </p>
                                    )}
                                    {createError && <p className="text-destructive text-xs">{createError}</p>}
                                </>
                            ) : (
                                <div className="grid grid-cols-2 gap-3">
                                    <Input placeholder="Nombre" value={d.guest_name} onChange={(e) => form.setData('guest_name', e.target.value)} />
                                    <Input
                                        placeholder="Teléfono"
                                        inputMode="tel"
                                        value={d.guest_phone}
                                        onChange={(e) => form.setData('guest_phone', e.target.value)}
                                    />
                                </div>
                            )}
                            {(errors.user_id || form.errors.guest_name) && (
                                <p className="text-destructive text-sm">{errors.user_id || form.errors.guest_name}</p>
                            )}
                        </div>

                        {!d.coach_id && (
                            <div className="grid gap-2">
                                <div className="flex items-baseline justify-between">
                                    <Label>Jugadores 2, 3 y 4</Label>
                                    <span className="text-muted-foreground text-xs">Opcional · se pueden sumar después</span>
                                </div>
                                {mates.map((m, i) => (
                                    <MateRow
                                        key={i}
                                        n={i + 2}
                                        mate={m}
                                        exclude={[player?.id, ...mates.map((x) => x.player?.id)].filter((x): x is number => !!x)}
                                        onChange={(next) => setMates((all) => all.map((x, j) => (j === i ? next : x)))}
                                    />
                                ))}
                            </div>
                        )}

                        {coaches.length > 0 && (
                            <Field label="Profesor" hint="Con profesor la reserva queda como clase.">
                                <NativeSelect
                                    value={d.coach_id}
                                    onChange={(e) => form.setData('coach_id', e.target.value ? Number(e.target.value) : '')}
                                >
                                    <option value="">Sin profesor</option>
                                    {coaches.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                        )}

                        {/* Cotización */}
                        <div
                            className={cn(
                                'rounded-2xl border p-4',
                                quote && !quote.available ? 'border-rose-300 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10' : 'bg-muted/40',
                            )}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">Valor</div>
                                    <div className="tabular font-display text-3xl font-bold">{quoting && !quote ? '—' : clp(total)}</div>
                                    <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                                        {quote?.rate && <span>Tarifa {quote.rate}</span>}
                                        {quote?.prorated_from && (
                                            <span className="font-semibold text-amber-600">
                                                Tarifa de {quote.prorated_from} min, calculada en proporción
                                            </span>
                                        )}
                                        {quote?.member && (
                                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                                                <Star className="size-3 fill-current" /> Precio socio
                                            </span>
                                        )}
                                        {(d.discount || 0) > 0 && <span className="line-through">{clp(base)}</span>}
                                        {d.price !== '' && <span className="text-primary font-semibold">Precio manual</span>}
                                    </div>
                                </div>
                                <div className="shrink-0 pt-1">
                                    {quoting ? (
                                        <Loader2 className="text-muted-foreground size-5 animate-spin" />
                                    ) : quote?.available === false ? (
                                        <span className="flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                                            <AlertTriangle className="size-4" /> Horario ocupado
                                        </span>
                                    ) : quote ? (
                                        <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                                            <CheckCircle2 className="size-4" /> Disponible
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                        </div>

                        {quote && quote.rate === null && d.price === '' && (
                            <p className="-mt-2 flex items-start gap-1.5 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="mt-px size-3.5 shrink-0" />
                                <span>
                                    Este horario no tiene tarifa: la reserva quedará en $0.
                                    {canPrice
                                        ? ' Escribe aquí el valor de la cancha (o crea las tarifas en Canchas y tarifas).'
                                        : ' Pide a un encargado que fije el precio o revisa las tarifas.'}
                                </span>
                            </p>
                        )}
                        {quote && quote.rate === null && canPrice && (
                            <Field label="Valor de la cancha" error={form.errors.price} className="-mt-2">
                                <MoneyInput value={d.price} onChange={(v) => form.setData('price', v)} placeholder="Ej.: 24.000" />
                            </Field>
                        )}

                        <button
                            type="button"
                            onClick={() => setMore((v) => !v)}
                            className="text-primary -my-2 flex items-center gap-1 self-start text-xs font-semibold"
                        >
                            <ChevronDown className={cn('size-3.5 transition', more && 'rotate-180')} />
                            {canPrice ? 'Descuento, precio manual y notas' : 'Notas'}
                        </button>
                        {more && (
                            <div className="grid gap-3 rounded-2xl border border-dashed p-4 sm:grid-cols-2">
                                {canPrice && (
                                    <>
                                        <Field label="Descuento" error={form.errors.discount}>
                                            <MoneyInput value={d.discount} onChange={(v) => form.setData('discount', v)} placeholder="0" />
                                        </Field>
                                        <Field label="Motivo del descuento" error={form.errors.discount_reason}>
                                            <Input
                                                value={d.discount_reason}
                                                onChange={(e) => form.setData('discount_reason', e.target.value)}
                                                placeholder="Ej.: cliente frecuente"
                                            />
                                        </Field>
                                        <Field label="Precio manual" hint="Reemplaza la tarifa." error={form.errors.price}>
                                            <MoneyInput
                                                value={d.price}
                                                onChange={(v) => form.setData('price', v)}
                                                placeholder={quote ? String(quote.price) : ''}
                                            />
                                        </Field>
                                    </>
                                )}
                                <Field label="Notas" error={form.errors.notes} className="sm:col-span-2">
                                    <Textarea rows={2} value={d.notes} onChange={(e) => form.setData('notes', e.target.value)} />
                                </Field>
                            </div>
                        )}

                        {/* Cobro inmediato (solo con permiso para cobrar) */}
                        {canCollect && (
                            <div className="grid gap-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[13px] font-medium">Cobrar ahora</span>
                                    <div className="flex gap-1">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 px-2 text-xs"
                                            onClick={() => form.setData('pay_amount', total)}
                                            disabled={!total}
                                        >
                                            Total
                                        </Button>
                                        {total > 0 && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="h-7 px-2 text-xs"
                                                onClick={() => form.setData('pay_amount', Math.round(total / 2))}
                                            >
                                                Mitad
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 px-2 text-xs"
                                            onClick={() => form.setData('pay_amount', '')}
                                        >
                                            Nada
                                        </Button>
                                    </div>
                                </div>
                                <MoneyInput value={d.pay_amount} onChange={(v) => form.setData('pay_amount', v)} placeholder="0 (queda con saldo)" />
                                {(d.pay_amount || 0) > 0 && (
                                    <MethodPicker methods={methods} value={d.pay_method} onChange={(v) => form.setData('pay_method', v)} />
                                )}
                                {form.errors.pay_amount && <p className="text-destructive text-sm">{form.errors.pay_amount}</p>}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="bg-background/95 sticky bottom-0 gap-2 border-t px-6 py-4 backdrop-blur">
                        {(mode === 'player' ? !player : !d.guest_name.trim()) && (
                            <p className="w-full text-center text-xs font-medium text-amber-700 sm:order-first sm:mr-auto sm:w-auto sm:text-left dark:text-amber-300">
                                {mode === 'player'
                                    ? 'Falta el titular: búscalo arriba y elígelo de la lista, o anótalo como invitado.'
                                    : 'Falta el nombre del invitado (titular).'}
                            </p>
                        )}
                        <Button type="button" variant="outline" onClick={onClose}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || (mode === 'player' ? !player : !d.guest_name.trim())}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {coachLabel(d.coach_id)} {total > 0 && `· ${clp(total)}`}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function coachLabel(coach: number | '') {
    return coach ? (
        <>
            <GraduationCap /> Reservar clase
        </>
    ) : (
        'Reservar'
    );
}

type Mate = { player: FoundPlayer | null; guest: string };
const EMPTY_MATES: Mate[] = [
    { player: null, guest: '' },
    { player: null, guest: '' },
    { player: null, guest: '' },
];

/** Acompañante del titular: jugador del club o invitado (solo nombre). */
function MateRow({ n, mate, exclude, onChange }: { n: number; mate: Mate; exclude: number[]; onChange: (m: Mate) => void }) {
    return (
        <div className="flex items-center gap-2">
            <span className="border-muted-foreground/40 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed text-xs font-bold">
                {n}
            </span>
            {mate.guest ? (
                <div className="bg-muted/40 flex h-10 flex-1 items-center justify-between rounded-md border px-3 text-sm">
                    <span className="truncate">
                        {mate.guest} <span className="text-muted-foreground text-xs">· invitado</span>
                    </span>
                    <button
                        type="button"
                        className="text-muted-foreground hover:text-foreground"
                        onClick={() => onChange({ player: null, guest: '' })}
                        aria-label="Quitar"
                    >
                        <X className="size-4" />
                    </button>
                </div>
            ) : (
                <PlayerSearch
                    className="flex-1"
                    value={mate.player}
                    onChange={(p) => onChange({ player: p, guest: '' })}
                    exclude={exclude}
                    onCreate={(text) => onChange({ player: null, guest: text })}
                    createLabel={(text) => `Anotar «${text}» como invitado`}
                    placeholder="Buscar jugador o escribir invitado…"
                />
            )}
        </div>
    );
}
