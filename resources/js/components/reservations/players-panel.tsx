import { Field, MoneyInput } from '@/components/padel/field';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, PlayerSlot, Reservation } from '@/types';
import { BadgePercent, Check, Loader2, Pencil, Star, UserPlus, Users, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { sendAction } from './http';
import { MethodPicker } from './method-picker';

type Mode = 'player' | 'discount' | 'pay';

/**
 * Jugadores de la cancha (4 en dobles): quién juega, cuánto paga cada uno,
 * descuentos o invitaciones por persona y cupos libres para armar el partido.
 */
export function PlayersPanel({ r, methods }: { r: Reservation; methods: Option[] }) {
    const slots = r.slots ?? [];
    const [open, setOpen] = useState<{ slot: number; mode: Mode } | null>(null);
    const [busy, setBusy] = useState(false);
    const filled = slots.filter((s) => s.player).length;
    const missing = slots.length - filled;
    const can = r.can ?? { manage: false, discount: false, collect: false };
    const taken = slots.map((s) => s.player?.user_id).filter((x): x is number => !!x);

    const run = (method: 'put' | 'post' | 'delete', url: string, data: Record<string, unknown> = {}) => {
        setBusy(true);
        sendAction(method, url, data, { onDone: () => setOpen(null), onFinish: () => setBusy(false) });
    };
    const toggle = (slot: number, mode: Mode) => setOpen((o) => (o?.slot === slot && o.mode === mode ? null : { slot, mode }));

    return (
        <div>
            <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase">
                    <Users className="size-3.5" /> Jugadores {filled}/{slots.length}
                </div>
                {missing > 0 ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                        {missing === 1 ? 'Falta 1 jugador' : `Faltan ${missing} jugadores`}
                    </span>
                ) : (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                        Cancha completa
                    </span>
                )}
            </div>
            <ul className="divide-y rounded-xl border">
                {slots.map((s) => (
                    <li key={s.slot}>
                        <SlotRow s={s} can={can} active={open?.slot === s.slot ? open.mode : null} onToggle={(m) => toggle(s.slot, m)} />
                        {open?.slot === s.slot && (
                            <div className="bg-muted/30 border-t p-3">
                                {open.mode === 'player' && (
                                    <PlayerForm
                                        s={s}
                                        exclude={taken}
                                        busy={busy}
                                        onSave={(data) =>
                                            run('put', route('admin.reservations.players.set', { reservation: r.id, slot: s.slot }), data)
                                        }
                                        onClear={
                                            s.slot > 1 && s.player
                                                ? () => run('delete', route('admin.reservations.players.clear', { reservation: r.id, slot: s.slot }))
                                                : undefined
                                        }
                                    />
                                )}
                                {open.mode === 'discount' && (
                                    <DiscountForm
                                        s={s}
                                        busy={busy}
                                        onSave={(data) =>
                                            run('post', route('admin.reservations.players.discount', { reservation: r.id, slot: s.slot }), data)
                                        }
                                    />
                                )}
                                {open.mode === 'pay' && (
                                    <SlotPayForm
                                        s={s}
                                        methods={methods}
                                        busy={busy}
                                        onPay={(data) => run('post', route('admin.reservations.pay', r.id), { ...data, slot: s.slot })}
                                        onPayAll={(method) =>
                                            run('post', route('admin.reservations.players.pay-all', { reservation: r.id, slot: s.slot }), { method })
                                        }
                                    />
                                )}
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function SlotRow({
    s,
    can,
    active,
    onToggle,
}: {
    s: PlayerSlot;
    can: { manage: boolean; discount: boolean; collect: boolean };
    active: Mode | null;
    onToggle: (m: Mode) => void;
}) {
    if (!s.player) {
        return (
            <button
                type="button"
                disabled={!can.manage}
                onClick={() => onToggle('player')}
                className={cn(
                    'enabled:hover:bg-accent flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition',
                    active && 'bg-accent',
                )}
            >
                <SlotNumber n={s.slot} empty />
                <span className="text-muted-foreground flex-1 italic">Cupo libre</span>
                <span className="tabular text-muted-foreground text-xs">{s.balance > 0 ? clp(s.balance) : 'Ya pagado'}</span>
                {can.manage && (
                    <span className="text-primary inline-flex items-center gap-1 text-xs font-semibold">
                        <UserPlus className="size-3.5" /> Agregar
                    </span>
                )}
            </button>
        );
    }
    const p = s.player;
    return (
        <div className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <SlotNumber n={s.slot} />
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{p.name}</span>
                    {p.is_member && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Socio" />}
                </div>
                <div className="text-muted-foreground flex flex-wrap gap-x-2 text-[11px]">
                    {s.slot === 1 && <span>Titular</span>}
                    {p.guest && <span>Invitado</span>}
                    {(s.extras_due ?? 0) > 0 && <span className="font-semibold text-amber-600">+ consumos {clp(s.extras_due ?? 0)}</span>}
                    {s.discount > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                            −{clp(s.discount)}
                            {s.discount_reason && ` · ${s.discount_reason}`}
                        </span>
                    )}
                </div>
            </div>
            <div className="text-right">
                {s.due === 0 ? (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Sin costo</span>
                ) : s.balance === 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <Check className="size-3.5" /> {s.paid > 0 ? `Pagó ${clp(s.paid)}` : 'Pagado en el total'}
                    </span>
                ) : (
                    <>
                        <div className="tabular text-xs font-bold text-amber-600">Debe {clp(s.balance)}</div>
                        {s.paid > 0 && <div className="tabular text-muted-foreground text-[11px]">pagó {clp(s.paid)}</div>}
                    </>
                )}
            </div>
            <div className="flex shrink-0 gap-0.5">
                {can.collect && (s.balance > 0 || (s.extras_due ?? 0) > 0) && (
                    <IconAction icon={Wallet} label="Cobrar su parte" active={active === 'pay'} onClick={() => onToggle('pay')} />
                )}
                {can.discount && (
                    <IconAction
                        icon={BadgePercent}
                        label="Descuento o invitación"
                        active={active === 'discount'}
                        onClick={() => onToggle('discount')}
                    />
                )}
                {can.manage && <IconAction icon={Pencil} label="Cambiar jugador" active={active === 'player'} onClick={() => onToggle('player')} />}
            </div>
        </div>
    );
}

function SlotNumber({ n, empty = false }: { n: number; empty?: boolean }) {
    return (
        <span
            className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                empty ? 'border-muted-foreground/40 text-muted-foreground border border-dashed' : 'bg-primary text-primary-foreground',
            )}
        >
            {n}
        </span>
    );
}

function IconAction({ icon: Icon, label, active, onClick }: { icon: typeof Wallet; label: string; active: boolean; onClick: () => void }) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            onClick={onClick}
            className={cn(
                'text-muted-foreground hover:bg-accent hover:text-foreground flex size-8 items-center justify-center rounded-lg transition',
                active && 'bg-accent text-foreground',
            )}
        >
            <Icon className="size-4" />
        </button>
    );
}

function PlayerForm({
    s,
    exclude,
    busy,
    onSave,
    onClear,
}: {
    s: PlayerSlot;
    exclude: number[];
    busy: boolean;
    onSave: (d: Record<string, unknown>) => void;
    onClear?: () => void;
}) {
    const [mode, setMode] = useState<'player' | 'guest'>(s.player?.guest ? 'guest' : 'player');
    const [player, setPlayer] = useState<FoundPlayer | null>(null);
    const [name, setName] = useState(s.player?.guest ? s.player.name : '');
    const [phone, setPhone] = useState(s.player?.guest ? (s.player.phone ?? '') : '');
    const ready = mode === 'player' ? !!player : name.trim().length > 1;

    return (
        <div className="grid gap-3">
            <div className="bg-background grid grid-cols-2 gap-1 rounded-lg border p-1">
                {(['player', 'guest'] as const).map((m) => (
                    <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className={cn(
                            'h-8 rounded-md text-xs font-semibold transition',
                            mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                        )}
                    >
                        {m === 'player' ? 'Jugador del club' : 'Invitado'}
                    </button>
                ))}
            </div>
            {mode === 'player' ? (
                <PlayerSearch value={player} onChange={setPlayer} exclude={exclude} placeholder="Nombre, teléfono o RUT…" />
            ) : (
                <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                    <Input placeholder="Teléfono (opcional)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
                </div>
            )}
            <div className="flex items-center justify-between gap-2">
                {onClear ? (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={busy}
                        onClick={onClear}
                    >
                        <X /> Liberar cupo
                    </Button>
                ) : (
                    <span />
                )}
                <Button
                    type="button"
                    size="sm"
                    disabled={busy || !ready}
                    onClick={() => onSave(mode === 'player' ? { user_id: player?.id } : { name: name.trim(), phone: phone.trim() || null })}
                >
                    {busy && <Loader2 className="animate-spin" />}
                    {s.player ? 'Cambiar' : 'Agregar'} jugador {s.slot}
                </Button>
            </div>
        </div>
    );
}

function DiscountForm({ s, busy, onSave }: { s: PlayerSlot; busy: boolean; onSave: (d: Record<string, unknown>) => void }) {
    const [amount, setAmount] = useState<number | ''>(s.discount || '');
    const [reason, setReason] = useState(s.discount_reason ?? '');
    const presets = [
        { label: 'Invitado (no paga)', amount: s.base, reason: 'Invitado' },
        { label: '50%', amount: Math.round(s.base / 2), reason: reason || 'Descuento 50%' },
    ];
    return (
        <div className="grid gap-3">
            <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                    <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                            setAmount(p.amount);
                            setReason(p.reason);
                        }}
                        className="bg-background hover:border-primary/50 rounded-full border px-2.5 py-1 text-xs font-medium"
                    >
                        {p.label}
                    </button>
                ))}
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-2">
                <Field label="Descuento">
                    <MoneyInput value={amount} onChange={setAmount} />
                </Field>
                <Field label="Motivo">
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: socio, invitado, promoción" />
                </Field>
            </div>
            <p className="text-muted-foreground text-xs">
                Su parte es {clp(s.base)}; con este descuento paga{' '}
                <strong className="text-foreground">{clp(Math.max(0, s.base - (Number(amount) || 0)))}</strong>.
            </p>
            <div className="flex justify-end gap-2">
                {s.discount > 0 && (
                    <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onSave({ amount: 0 })}>
                        Quitar descuento
                    </Button>
                )}
                <Button
                    type="button"
                    size="sm"
                    disabled={busy || !amount || !reason.trim() || Number(amount) > s.base}
                    onClick={() => onSave({ amount, reason: reason.trim() })}
                >
                    {busy && <Loader2 className="animate-spin" />}
                    Aplicar
                </Button>
            </div>
        </div>
    );
}

function SlotPayForm({
    s,
    methods,
    busy,
    onPay,
    onPayAll,
}: {
    s: PlayerSlot;
    methods: Option[];
    busy: boolean;
    onPay: (d: Record<string, unknown>) => void;
    onPayAll: (method: string) => void;
}) {
    const [amount, setAmount] = useState<number | ''>(s.balance);
    const [method, setMethod] = useState(methods[0]?.value ?? 'cash');
    const extras = s.extras_due ?? 0;
    if (extras > 0) {
        const total = Math.max(s.balance, 0) + extras;
        return (
            <div className="grid gap-3">
                <div className="flex items-end justify-between text-sm">
                    <span className="text-muted-foreground">
                        Cancha {clp(Math.max(s.balance, 0))} · consumos {clp(extras)}
                    </span>
                    <span className="tabular font-display text-xl font-bold">{clp(total)}</span>
                </div>
                <MethodPicker methods={methods} value={method} onChange={setMethod} />
                <Button type="button" disabled={busy} onClick={() => onPayAll(method)}>
                    {busy && <Loader2 className="animate-spin" />}
                    Cobrar todo {clp(total)} a {s.player?.name.split(' ')[0]}
                </Button>
            </div>
        );
    }
    return (
        <div className="grid gap-3">
            <MoneyInput value={amount} onChange={setAmount} />
            <MethodPicker methods={methods} value={method} onChange={setMethod} />
            <Button type="button" disabled={busy || !amount || Number(amount) > s.balance} onClick={() => onPay({ amount, method })}>
                {busy && <Loader2 className="animate-spin" />}
                Cobrar {amount ? clp(Number(amount)) : ''} a {s.player?.name.split(' ')[0]}
            </Button>
        </div>
    );
}
