import { ConfirmAction } from '@/components/padel/confirm-action';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { maxQty, ProductPicker } from '@/components/padel/product-picker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { clp, dateLabel, fromMinutes, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Court, Option, Reservation } from '@/types';
import {
    Ban,
    CalendarClock,
    CheckCheck,
    CircleCheck,
    GraduationCap,
    Loader2,
    MessageCircle,
    MoveRight,
    Phone,
    Plus,
    Receipt,
    Repeat,
    ShoppingBag,
    StickyNote,
    Trash2,
    TriangleAlert,
    Users,
    UserX,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { getJson, sendAction } from './http';
import { MethodPicker } from './method-picker';
import { MethodSwitch, VoidPaymentButton } from './payment-controls';
import { PlayersPanel } from './players-panel';

/** Detalle de la reserva tal como lo entrega `admin.reservations.show`. */
type Extra = {
    id: number;
    concept: string;
    quantity: number;
    unit_price: number;
    total: number;
    paid: number;
    balance: number;
    participant_id: number | null;
    player: string | null;
};
type CatalogProduct = { id: number; name: string; price: number; stock: number | null };
type SheetReservation = Reservation & {
    can?: { manage: boolean; cancel: boolean; discount: boolean; collect: boolean; refund?: boolean };
    /** Consumos (productos del club) que se cobran junto con la cancha. */
    extras?: Extra[];
    extras_due?: number;
    products?: CatalogProduct[];
    /** Si hay una caja abierta (un cobro en efectivo sin caja queda fuera de los cierres hasta abrirla). */
    register_open?: boolean;
};

const DEFAULT_METHODS: Option[] = [
    { value: 'cash', label: 'Efectivo' },
    { value: 'transfer', label: 'Transferencia' },
    { value: 'debit', label: 'Débito' },
    { value: 'credit', label: 'Crédito' },
];

/** Horarios cada 30 minutos para mover la reserva cuando no se conoce el horario del club (por ejemplo, desde la lista). */
const ALL_TIMES = Array.from({ length: 48 }, (_, i) => fromMinutes(i * 30));

/**
 * Detalle de una reserva, cargado por id: se puede abrir desde la grilla, la lista o la ficha de un jugador.
 * `courts`, `methods` y `times` son opcionales; sin canchas no se ofrece mover la reserva.
 */
export function ReservationSheet({
    id,
    onClose,
    courts = [],
    methods = DEFAULT_METHODS,
    times = ALL_TIMES,
    version,
}: {
    id: number | null;
    onClose: () => void;
    courts?: Court[];
    methods?: Option[];
    times?: string[];
    /** Cambia cuando la página se recarga (tras una acción), para refrescar el detalle. */
    version?: unknown;
}) {
    const [r, setR] = useState<SheetReservation | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(() => {
        if (!id) return;
        setLoading(true);
        getJson<SheetReservation>(route('admin.reservations.show', id))
            .then((data) => {
                setR(data);
                setError(null);
            })
            .catch((e) => setError((e as Error).message))
            .finally(() => setLoading(false));
    }, [id]);

    useEffect(() => {
        if (id) {
            setR(null);
            load();
        }
    }, [id, load]);

    // Refresca el detalle cuando cambian los datos de la grilla (tras una acción).
    useEffect(() => {
        if (id) load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [version]);

    const act = (key: string, url: string, data: Record<string, unknown> = {}, after?: () => void) => {
        setBusy(key);
        sendAction('post', url, data, { onDone: after, onFinish: () => setBusy(null) });
    };

    const cancelled = r ? ['cancelled', 'late_cancelled'].includes(r.status.value) : false;
    // Una cancelación tardía se sigue cobrando (su cargo).
    const collectable = r ? !cancelled || r.status.value === 'late_cancelled' : false;
    const can = {
        manage: r?.can?.manage ?? false,
        cancel: r?.can?.cancel ?? false,
        discount: r?.can?.discount ?? false,
        collect: r?.can?.collect ?? false,
        refund: r?.can?.refund ?? false,
    };
    const finished = r ? ['played', 'no_show'].includes(r.status.value) : false;

    return (
        <Sheet open={id !== null} onOpenChange={(v) => !v && onClose()}>
            <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md [&>button:last-child]:text-white">
                {!r ? (
                    <div className="space-y-4 p-6">
                        <SheetHeader>
                            <SheetTitle>{error ? 'No se pudo cargar' : 'Cargando reserva…'}</SheetTitle>
                            <SheetDescription>{error ?? ' '}</SheetDescription>
                        </SheetHeader>
                        {!error && (
                            <>
                                <Skeleton className="h-24 rounded-2xl" />
                                <Skeleton className="h-40 rounded-2xl" />
                                <Skeleton className="h-28 rounded-2xl" />
                            </>
                        )}
                    </div>
                ) : (
                    <>
                        <SheetHeader className="bg-court-pattern bg-court relative space-y-1 px-6 pt-6 pb-5 text-left text-white">
                            <div className="flex flex-wrap items-center gap-1.5 pr-8">
                                <EnumBadge value={r.status} />
                                <EnumBadge value={r.type} />
                                {r.series_id && <EnumBadge tone="info">Turno fijo</EnumBadge>}
                                {loading && <Loader2 className="size-3.5 animate-spin text-white/60" />}
                            </div>
                            <SheetTitle className="font-display pt-1 text-2xl text-white">{r.holder}</SheetTitle>
                            <SheetDescription className="flex flex-wrap items-center gap-x-3 text-white/75">
                                <span className="flex items-center gap-1">
                                    <CalendarClock className="size-3.5" />
                                    {dateLabel(r.date)} · {r.start}–{r.end}
                                </span>
                                <span>{r.court}</span>
                            </SheetDescription>
                            {r.holder_phone && (
                                <div className="flex gap-2 pt-2">
                                    <a
                                        href={`tel:${r.holder_phone}`}
                                        className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium hover:bg-white/20"
                                    >
                                        <Phone className="size-3.5" /> {r.holder_phone}
                                    </a>
                                    <a
                                        href={r.whatsapp ?? `https://wa.me/${r.holder_phone.replace(/\D/g, '')}`}
                                        title="Abre WhatsApp con el mensaje de la reserva listo para enviar"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="bg-ball text-ball-foreground inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold hover:opacity-90"
                                    >
                                        <MessageCircle className="size-3.5" /> Enviar por WhatsApp
                                    </a>
                                </div>
                            )}
                        </SheetHeader>

                        <div className="grid gap-5 p-6">
                            {!cancelled && r.list_price === 0 ? (
                                <NoPrice
                                    canSet={can.discount}
                                    busy={busy === 'price'}
                                    onSave={(price) => act('price', route('admin.reservations.price', r.id), { price })}
                                />
                            ) : (
                                <MoneySummary
                                    r={r}
                                    canEdit={!cancelled && can.discount}
                                    busy={busy === 'price'}
                                    onSavePrice={(price) => act('price', route('admin.reservations.price', r.id), { price })}
                                />
                            )}

                            {!cancelled && r.slots && r.slots.length > 0 && <PlayersPanel r={r} methods={methods} />}

                            {!cancelled && can.collect && (
                                <Extras
                                    r={r}
                                    busy={busy}
                                    onAdd={(product_id, quantity, participant_id) =>
                                        act('extra', route('admin.reservations.extras.store', r.id), { product_id, quantity, participant_id })
                                    }
                                    onRemove={(sale) => {
                                        setBusy('extra-' + sale);
                                        sendAction(
                                            'delete',
                                            route('admin.reservations.extras.destroy', { reservation: r.id, sale }),
                                            {},
                                            { onFinish: () => setBusy(null) },
                                        );
                                    }}
                                />
                            )}

                            {collectable && can.collect && (r.extras_due ?? 0) > 0 && (
                                <PayAll
                                    total={Math.max(r.balance, 0) + (r.extras_due ?? 0)}
                                    court={Math.max(r.balance, 0)}
                                    extras={r.extras_due ?? 0}
                                    methods={methods}
                                    busy={busy === 'payall'}
                                    registerOpen={r.register_open ?? true}
                                    onPay={(method) => act('payall', route('admin.reservations.pay-all', r.id), { method })}
                                />
                            )}

                            {collectable && r.balance > 0 && can.collect && (
                                <PayForm
                                    r={r}
                                    methods={methods}
                                    split={!cancelled && !!r.slots?.length}
                                    title={cancelled ? 'Cobrar el cargo por cancelación' : undefined}
                                    registerOpen={r.register_open ?? true}
                                    busy={busy === 'pay'}
                                    onPay={(data) => act('pay', route('admin.reservations.pay', r.id), data)}
                                />
                            )}

                            {r.status.value === 'late_cancelled' && r.balance > 0 && can.discount && (
                                <ConfirmAction
                                    variant="outline"
                                    className="w-full"
                                    title={`¿Quitar la multa de ${clp(r.balance)}?`}
                                    description={`${r.holder} dejará de figurar como deudor por esta reserva. La cancelación queda igual y se anota en la auditoría.`}
                                    href={route('admin.reservations.waive-charge', r.id)}
                                    confirmLabel="Sí, quitar multa"
                                    onSuccess={onClose}
                                >
                                    <Ban /> Quitar multa
                                </ConfirmAction>
                            )}

                            {r.payments && r.payments.length > 0 && (
                                <div>
                                    <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase">
                                        <Receipt className="size-3.5" /> Pagos
                                    </div>
                                    <ul className="divide-y rounded-xl border text-sm">
                                        {r.payments.map((p) => (
                                            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                                                <div className="min-w-0">
                                                    <div className="font-medium">
                                                        {p.status.value === 'paid' && can.refund && p.method.value !== 'flow' ? (
                                                            <MethodSwitch
                                                                value={p.method.value}
                                                                methods={methods}
                                                                busy={busy === 'method-' + p.id}
                                                                onChange={(method) =>
                                                                    act('method-' + p.id, route('admin.payments.method', p.id), { method })
                                                                }
                                                            />
                                                        ) : (
                                                            p.method.label
                                                        )}
                                                        {p.player && <span className="text-muted-foreground font-normal"> · {p.player}</span>}
                                                    </div>
                                                    <div className="text-muted-foreground truncate text-xs">
                                                        {p.paid_at}
                                                        {p.received_by && ` · ${p.received_by}`}
                                                    </div>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-2">
                                                    {p.status.value === 'paid' && can.refund && p.method.value !== 'flow' && (
                                                        <VoidPaymentButton
                                                            busy={busy === 'void-' + p.id}
                                                            onConfirm={() =>
                                                                act(
                                                                    'void-' + p.id,
                                                                    route('admin.reservations.payments.void', { reservation: r.id, payment: p.id }),
                                                                )
                                                            }
                                                        />
                                                    )}
                                                    {p.status.value !== 'paid' && <EnumBadge value={p.status} />}
                                                    <span
                                                        className={cn(
                                                            'tabular font-semibold',
                                                            p.status.value !== 'paid' && 'text-muted-foreground line-through',
                                                        )}
                                                    >
                                                        {clp(p.amount)}
                                                    </span>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {!cancelled && can.manage && (
                                <div>
                                    <div className="text-muted-foreground mb-2 text-[11px] font-semibold tracking-wider uppercase">Estado</div>
                                    <div className="grid grid-cols-3 gap-2">
                                        <StatusButton
                                            icon={CircleCheck}
                                            label="Confirmada"
                                            active={r.status.value === 'confirmed'}
                                            busy={busy === 'confirmed'}
                                            onClick={() => act('confirmed', route('admin.reservations.status', r.id), { status: 'confirmed' })}
                                        />
                                        <StatusButton
                                            icon={CheckCheck}
                                            label="Jugada"
                                            active={r.status.value === 'played'}
                                            busy={busy === 'played'}
                                            tone="success"
                                            onClick={() => act('played', route('admin.reservations.status', r.id), { status: 'played' })}
                                        />
                                        <StatusButton
                                            icon={UserX}
                                            label="No llegó"
                                            active={r.status.value === 'no_show'}
                                            busy={busy === 'no_show'}
                                            tone="danger"
                                            onClick={() => act('no_show', route('admin.reservations.status', r.id), { status: 'no_show' })}
                                        />
                                    </div>
                                </div>
                            )}

                            <Details r={r} />

                            {!cancelled && can.manage && courts.length > 0 && (
                                <MoveForm
                                    r={r}
                                    courts={courts}
                                    times={times}
                                    busy={busy === 'move'}
                                    onMove={(data) => act('move', route('admin.reservations.move', r.id), data)}
                                />
                            )}

                            {!cancelled && r.series_id && can.cancel && (
                                <ConfirmAction
                                    variant="ghost"
                                    className="justify-start"
                                    title="¿Terminar este turno fijo?"
                                    description="Se cancelan sin cargo todas las reservas futuras del turno fijo. Las ya jugadas no cambian."
                                    href={route('admin.series.cancel', r.series_id)}
                                    confirmLabel="Terminar turno fijo"
                                    destructive
                                >
                                    <Repeat /> Terminar turno fijo
                                </ConfirmAction>
                            )}

                            {!cancelled && (!finished || r.paid === 0) && can.cancel && (
                                <CancelDialog
                                    r={r}
                                    canWaive={can.discount}
                                    busy={busy === 'cancel'}
                                    onCancel={(data, done) =>
                                        act('cancel', route('admin.reservations.cancel', r.id), data, () => {
                                            done();
                                            onClose();
                                        })
                                    }
                                />
                            )}
                            {can.cancel && (
                                <ConfirmAction
                                    variant="ghost"
                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive justify-start"
                                    title={`¿Eliminar la reserva de ${r.holder}?`}
                                    description={
                                        r.paid > 0
                                            ? `Esta reserva tiene pagos por ${clp(r.paid)}: reembolsa esos pagos antes de eliminarla, para que la caja cuadre.`
                                            : `${r.court} · ${dateLabel(r.date)} · ${r.start}. Se borra de la agenda y de los reportes, sin aviso al jugador. Úsalo para reservas hechas por error o de prueba; si el jugador no viene, mejor «Cancelar reserva». No se puede deshacer.`
                                    }
                                    href={route('admin.reservations.destroy', r.id)}
                                    method="delete"
                                    destructive
                                    confirmLabel="Sí, eliminar"
                                    onSuccess={onClose}
                                >
                                    <Trash2 /> Eliminar reserva
                                </ConfirmAction>
                            )}
                            {cancelled && r.cancel_reason && (
                                <p className="bg-muted text-muted-foreground rounded-xl px-3 py-2 text-sm">
                                    Motivo de cancelación: {r.cancel_reason}
                                </p>
                            )}
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}

/** Anular un pago con confirmación en dos pasos (sin diálogos del navegador). */
/** Consumos de la reserva: productos del club que se suman a la cuenta. */
function Extras({
    r,
    busy,
    onAdd,
    onRemove,
}: {
    r: SheetReservation;
    busy: string | null;
    onAdd: (productId: number, quantity: number, participantId: number | null) => void;
    onRemove: (saleId: number) => void;
}) {
    const products = r.products ?? [];
    const [productId, setProductId] = useState('');
    const [qty, setQty] = useState(1);
    const chosen = products.find((p) => String(p.id) === productId);
    const players = (r.slots ?? []).map((s) => s.player).filter((p): p is NonNullable<typeof p> => !!p);
    const [who, setWho] = useState('');
    const extras = r.extras ?? [];
    return (
        <div>
            <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase">
                <ShoppingBag className="size-3.5" /> Consumos
            </div>
            {extras.length > 0 && (
                <ul className="mb-2 divide-y rounded-xl border text-sm">
                    {extras.map((e) => (
                        <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                                <div className="font-medium">
                                    {e.quantity} × {e.concept}
                                    {e.player && <span className="text-muted-foreground font-normal"> · {e.player}</span>}
                                </div>
                                <div className={cn('text-xs', e.balance > 0 ? 'text-amber-600' : 'text-emerald-600')}>
                                    {e.balance > 0 ? 'Por cobrar' : 'Pagado'}
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="tabular font-semibold">{clp(e.total)}</span>
                                {e.paid === 0 && (
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="size-7"
                                        title="Quitar"
                                        disabled={busy === 'extra-' + e.id}
                                        onClick={() => onRemove(e.id)}
                                    >
                                        <Trash2 className="size-3.5" />
                                    </Button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {products.length === 0 && <NoProductsHint />}
            {products.length > 0 && (
                <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (productId) {
                            onAdd(Number(productId), qty, who ? Number(who) : null);
                            setProductId('');
                            setQty(1);
                        }
                    }}
                >
                    {players.length > 0 && (
                        <NativeSelect value={who} onChange={(e) => setWho(e.target.value)} className="w-full" aria-label="¿A quién?">
                            <option value="">A la reserva (sin jugador)</option>
                            {players.map((p) => (
                                <option key={p.id} value={p.id}>
                                    A {p.name}
                                </option>
                            ))}
                        </NativeSelect>
                    )}
                    <ProductPicker
                        products={products}
                        value={productId ? Number(productId) : null}
                        onChange={(id) => {
                            setProductId(id ? String(id) : '');
                            setQty(1);
                        }}
                        placeholder="Agregar producto…"
                        className="min-w-0 flex-1 basis-48"
                    />
                    <input
                        type="number"
                        min={1}
                        max={maxQty(chosen)}
                        value={qty}
                        onChange={(e) => setQty(Math.min(maxQty(chosen), Math.max(1, Number(e.target.value) || 1)))}
                        className="border-input bg-background h-10 w-14 rounded-md border px-2 text-center text-sm"
                        aria-label="Cantidad"
                    />
                    <Button type="submit" size="icon" className="size-10" disabled={!productId || busy === 'extra'} title="Agregar">
                        {busy === 'extra' ? <Loader2 className="animate-spin" /> : <Plus />}
                    </Button>
                </form>
            )}
        </div>
    );
}

/** Sin productos creados no hay qué anotar: indica dónde crearlos. */
export function NoProductsHint() {
    return (
        <p className="text-muted-foreground rounded-xl border border-dashed px-3 py-2.5 text-xs">
            Para anotar consumos (bebidas, grips…), primero crea tus productos con su precio en{' '}
            <a href={route('admin.products.index')} className="text-primary font-semibold underline-offset-2 hover:underline">
                Productos
            </a>
            .
        </p>
    );
}

/** Cobra de una vez la cancha y los consumos pendientes. */
function PayAll({
    total,
    court,
    extras,
    methods,
    busy,
    registerOpen,
    onPay,
}: {
    total: number;
    court: number;
    extras: number;
    methods: Option[];
    busy: boolean;
    registerOpen: boolean;
    onPay: (method: string) => void;
}) {
    const [method, setMethod] = useState(methods[0]?.value ?? 'cash');
    return (
        <div className="grid gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/60 p-4 dark:border-emerald-500/40 dark:bg-emerald-500/10">
            <div className="flex items-end justify-between gap-3">
                <div>
                    <div className="text-sm font-bold">Cobrar todo</div>
                    <div className="text-muted-foreground text-xs">
                        Cancha {clp(court)} · consumos {clp(extras)}
                    </div>
                </div>
                <div className="tabular font-display text-2xl font-bold">{clp(total)}</div>
            </div>
            <MethodPicker methods={methods} value={method} onChange={setMethod} />
            {method === 'cash' && !registerOpen && <NoRegisterWarning />}
            <Button disabled={busy} onClick={() => onPay(method)} className="h-11">
                {busy && <Loader2 className="animate-spin" />}
                Cobrar todo {clp(total)}
            </Button>
        </div>
    );
}

/** Reserva hecha en un horario sin tarifa: no está «pagada», le falta el valor. */
function NoPrice({ canSet, busy, onSave }: { canSet: boolean; busy: boolean; onSave: (price: number) => void }) {
    const [price, setPrice] = useState<number | ''>('');
    return (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
            <div className="font-semibold text-amber-900 dark:text-amber-200">Sin valor</div>
            <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                Este horario no tiene tarifa, así que la reserva quedó en $0.{' '}
                {canSet ? 'Escribe el valor de la cancha para poder cobrarla.' : 'Pide a un encargado que fije el valor.'}
            </p>
            {canSet && (
                <form
                    className="mt-3 flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (price !== '' && price > 0) onSave(price);
                    }}
                >
                    <MoneyInput value={price} onChange={setPrice} placeholder="Valor de la cancha" className="flex-1" />
                    <Button type="submit" disabled={busy || price === '' || price <= 0}>
                        Guardar
                    </Button>
                </form>
            )}
        </div>
    );
}

function MoneySummary({
    r,
    canEdit = false,
    busy = false,
    onSavePrice,
}: {
    r: Reservation;
    canEdit?: boolean;
    busy?: boolean;
    onSavePrice?: (price: number) => void;
}) {
    const [editing, setEditing] = useState(false);
    useEffect(() => setEditing(false), [r.id, r.list_price]);
    const due = r.amount_due;
    const ratio = due > 0 ? Math.min(r.paid / due, 1) : 1;
    return (
        <div className="bg-card rounded-2xl border p-4">
            <div className="flex items-end justify-between gap-3">
                <div>
                    <div className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                        {r.balance > 0 ? 'Saldo por cobrar' : 'Pagada'}
                    </div>
                    <div className={cn('tabular font-display text-3xl font-bold', r.balance > 0 ? 'text-amber-600' : 'text-emerald-600')}>
                        {clp(r.balance > 0 ? r.balance : r.paid)}
                    </div>
                </div>
                <div className="tabular text-muted-foreground text-right text-xs">
                    <div>
                        Pagado <span className="text-foreground font-semibold">{clp(r.paid)}</span>
                    </div>
                    <div>
                        de <span className="text-foreground font-semibold">{clp(due)}</span>
                    </div>
                </div>
            </div>
            <div className="bg-muted mt-3 h-1.5 overflow-hidden rounded-full">
                <div
                    className={cn('h-full rounded-full transition-all', ratio >= 1 ? 'bg-emerald-500' : 'bg-amber-500')}
                    style={{ width: `${ratio * 100}%` }}
                />
            </div>
            <dl className="tabular mt-3 grid grid-cols-2 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Precio lista</dt>
                <dd className="text-right">
                    {clp(r.list_price)}
                    {canEdit && onSavePrice && !editing && (
                        <button type="button" onClick={() => setEditing(true)} className="text-primary ml-2 font-semibold hover:underline">
                            Cambiar
                        </button>
                    )}
                </dd>
                {r.discount > 0 && (
                    <>
                        <dt className="text-muted-foreground">Descuento{r.discount_reason && ` (${r.discount_reason})`}</dt>
                        <dd className="text-right text-emerald-600">−{clp(r.discount)}</dd>
                    </>
                )}
                {due !== r.total && (
                    <>
                        <dt className="text-muted-foreground">Total reserva</dt>
                        <dd className="text-right">{clp(r.total)}</dd>
                    </>
                )}
                {r.coach && (
                    <>
                        <dt className="text-muted-foreground">Para el profesor</dt>
                        <dd className="text-right">{clp(r.coach_amount)}</dd>
                    </>
                )}
            </dl>
            {editing && onSavePrice && <PriceEditor r={r} busy={busy} onCancel={() => setEditing(false)} onSave={onSavePrice} />}
        </div>
    );
}

/**
 * Cambia el valor de la cancha después de creada la reserva (p. ej. un americano que se cobra
 * distinto de la tarifa). Se puede escribir el total o el valor por jugador; las cuotas de cada
 * jugador se recalculan solas y lo ya pagado se mantiene.
 */
function PriceEditor({ r, busy, onCancel, onSave }: { r: Reservation; busy: boolean; onCancel: () => void; onSave: (price: number) => void }) {
    const players = r.slots?.length ?? 0;
    const [mode, setMode] = useState<'total' | 'player'>(players > 0 ? 'player' : 'total');
    const [value, setValue] = useState<number | ''>('');
    const price = value === '' ? null : mode === 'player' ? value * players : value;
    const tooLow = price !== null && price - Math.min(r.discount, price) < r.paid;
    return (
        <form
            className="mt-3 grid gap-2 border-t pt-3"
            onSubmit={(e) => {
                e.preventDefault();
                if (price !== null && !tooLow) onSave(price);
            }}
        >
            <div className="text-xs font-semibold">Nuevo valor de la cancha</div>
            {players > 0 && (
                <div className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1 text-xs font-semibold">
                    {(['player', 'total'] as const).map((m) => (
                        <button
                            key={m}
                            type="button"
                            onClick={() => setMode(m)}
                            className={cn('rounded-md py-1.5', mode === m ? 'bg-background shadow-sm' : 'text-muted-foreground')}
                        >
                            {m === 'player' ? 'Por jugador' : 'Total'}
                        </button>
                    ))}
                </div>
            )}
            <MoneyInput value={value} onChange={setValue} placeholder={mode === 'player' ? 'Ej.: 10.000 por jugador' : 'Ej.: 40.000'} autoFocus />
            {price !== null && (
                <p className={cn('text-xs', tooLow ? 'text-destructive' : 'text-muted-foreground')}>
                    {tooLow
                        ? `Ya se pagaron ${clp(r.paid)}: el valor no puede quedar por debajo.`
                        : mode === 'player'
                          ? `${players} × ${clp(value as number)} = ${clp(price)} en total.`
                          : players > 0
                            ? `${clp(Math.floor(price / players))} por jugador.`
                            : null}
                </p>
            )}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button type="submit" size="sm" disabled={busy || price === null || tooLow}>
                    {busy && <Loader2 className="animate-spin" />}
                    Guardar
                </Button>
            </div>
        </form>
    );
}

function PayForm({
    r,
    methods,
    split,
    title,
    registerOpen,
    busy,
    onPay,
}: {
    r: Reservation;
    methods: Option[];
    split: boolean;
    title?: string;
    registerOpen: boolean;
    busy: boolean;
    onPay: (d: Record<string, unknown>) => void;
}) {
    const [amount, setAmount] = useState<number | ''>(r.balance);
    const [method, setMethod] = useState(methods[0]?.value ?? 'cash');
    useEffect(() => setAmount(r.balance), [r.balance, r.id]);
    return (
        <div className="border-primary/25 bg-primary/5 grid gap-3 rounded-2xl border p-4">
            <div>
                <div className="text-sm font-bold">{title ?? (split ? 'Cobrar la cancha completa' : 'Registrar pago')}</div>
                {split && <p className="text-muted-foreground text-xs">Cuando uno paga por todos. Para cobrar a cada jugador, usa su fila.</p>}
            </div>
            <MoneyInput value={amount} onChange={setAmount} className="[&_input]:h-12 [&_input]:text-lg [&_input]:font-semibold" />
            <MethodPicker methods={methods} value={method} onChange={setMethod} />
            {method === 'cash' && !registerOpen && <NoRegisterWarning />}
            <Button disabled={busy || !amount} onClick={() => onPay({ amount, method })} className="h-11">
                {busy && <Loader2 className="animate-spin" />}
                Cobrar {amount ? clp(amount) : ''}
            </Button>
        </div>
    );
}

function StatusButton({
    icon: Icon,
    label,
    active,
    busy,
    tone = 'primary',
    onClick,
}: {
    icon: typeof CircleCheck;
    label: string;
    active: boolean;
    busy: boolean;
    tone?: 'primary' | 'success' | 'danger';
    onClick: () => void;
}) {
    const activeCls = {
        primary: 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
        success: 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
        danger: 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
    }[tone];
    return (
        <button
            type="button"
            disabled={active || busy}
            onClick={onClick}
            className={cn(
                'flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition disabled:cursor-default',
                active ? activeCls : 'hover:border-primary/40 hover:bg-accent',
            )}
        >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}
            {label}
        </button>
    );
}

function Details({ r }: { r: Reservation }) {
    const rows: [typeof Users, React.ReactNode][] = [];
    if (r.coach) rows.push([GraduationCap, <>Clase con {r.coach.name}</>]);
    if (r.participants.length && !r.slots?.length) rows.push([Users, r.participants.map((p) => p.name).join(', ')]);
    if (r.notes) rows.push([StickyNote, r.notes]);
    return (
        <div className="space-y-2 text-sm">
            {rows.map(([Icon, text], i) => (
                <div key={i} className="flex gap-2">
                    <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                    <span>{text}</span>
                </div>
            ))}
            <p className="text-muted-foreground text-xs">
                Creada {r.created_at}
                {r.created_by && ` por ${r.created_by}`}
            </p>
        </div>
    );
}

function MoveForm({
    r,
    courts,
    times,
    busy,
    onMove,
}: {
    r: Reservation;
    courts: Court[];
    times: string[];
    busy: boolean;
    onMove: (d: Record<string, unknown>) => void;
}) {
    const [open, setOpen] = useState(false);
    const [courtId, setCourtId] = useState(r.court_id);
    const [date, setDate] = useState(r.date);
    const [time, setTime] = useState(r.start);
    const [minutes, setMinutes] = useState(r.minutes);
    useEffect(() => {
        setCourtId(r.court_id);
        setDate(r.date);
        setTime(r.start);
        setMinutes(r.minutes);
    }, [r.id, r.court_id, r.date, r.start, r.minutes]);
    const court = courts.find((c) => c.id === courtId);
    const durations = Array.from(new Set([...(court?.durations ?? [60, 90, 120]), r.minutes])).sort((a, b) => a - b);
    const opts = times.includes(time) ? times : [time, ...times];
    const changed = courtId !== r.court_id || date !== r.date || time !== r.start || minutes !== r.minutes;

    if (!open) {
        return (
            <Button variant="outline" onClick={() => setOpen(true)} className="justify-start">
                <MoveRight /> Mover o cambiar duración
            </Button>
        );
    }
    return (
        <div className="grid gap-3 rounded-2xl border p-4">
            <div className="text-sm font-bold">Mover reserva</div>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Cancha">
                    <NativeSelect value={courtId} onChange={(e) => setCourtId(Number(e.target.value))}>
                        {courts.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
                <Field label="Fecha">
                    <input
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="border-input bg-background flex h-10 w-full rounded-md border px-3 text-sm"
                    />
                </Field>
                <Field label="Inicio">
                    <NativeSelect value={time} onChange={(e) => setTime(e.target.value)}>
                        {opts.map((t) => (
                            <option key={t} value={t}>
                                {t}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
                <Field label="Duración">
                    <NativeSelect value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                        {durations.map((m) => (
                            <option key={m} value={m}>
                                {m} min · hasta {fromMinutes((toMinutes(time) + m) % 1440)}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
            </div>
            <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setOpen(false)}>
                    Volver
                </Button>
                <Button disabled={!changed || busy} onClick={() => onMove({ court_id: courtId, starts_at: `${date} ${time}`, minutes })}>
                    {busy && <Loader2 className="animate-spin" />}
                    Mover
                </Button>
            </div>
        </div>
    );
}

/** Aviso: un cobro en efectivo sin caja abierta se suma a la caja cuando se abra hoy. */
export function NoRegisterWarning() {
    return (
        <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300">
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
            No hay caja abierta. El efectivo quedará registrado y se sumará a la caja cuando se abra hoy.
        </p>
    );
}

function CancelDialog({
    r,
    canWaive,
    busy,
    onCancel,
}: {
    r: Reservation;
    canWaive: boolean;
    busy: boolean;
    onCancel: (d: Record<string, unknown>, done: () => void) => void;
}) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    // Si ya pasó la hora (no llegaron), por defecto se baja sin multa.
    const started = new Date(`${r.date}T${r.start}`) < new Date();
    const [waive, setWaive] = useState(started && canWaive);
    return (
        <>
            <Button
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive justify-start"
                onClick={() => setOpen(true)}
            >
                <Ban /> Cancelar reserva
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>¿Cancelar la reserva de {r.holder}?</DialogTitle>
                        <DialogDescription>
                            {r.court} · {dateLabel(r.date)} · {r.start}.{' '}
                            {started
                                ? 'Ya pasó la hora: úsalo si no llegaron. Deja de figurar como deuda y no se le envía correo.'
                                : 'Si se cancela fuera de plazo, queda un cargo según las reglas del club.'}
                        </DialogDescription>
                    </DialogHeader>
                    {r.paid > 0 && (
                        <p className="flex items-start gap-1.5 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                            <span>
                                Esta reserva tiene pagos por {clp(r.paid)}. Cancelarla no los devuelve: si corresponde, reembolsa desde Caja (o
                                déjalos como abono del cargo por cancelación).
                            </span>
                        </p>
                    )}
                    <Textarea placeholder="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
                    {canWaive && (
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm">
                            <Checkbox checked={waive} onCheckedChange={(v) => setWaive(v === true)} className="mt-0.5" />
                            <span>
                                <span className="font-medium">No cobrar multa</span>
                                <span className="text-muted-foreground block text-xs">Cancela sin cargo aunque esté fuera de plazo.</span>
                            </span>
                        </label>
                    )}
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setOpen(false)}>
                            Volver
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={busy}
                            onClick={() =>
                                onCancel({ reason: reason || null, waive }, () => {
                                    setOpen(false);
                                    setReason('');
                                    setWaive(started && canWaive);
                                })
                            }
                        >
                            {busy && <Loader2 className="animate-spin" />}
                            Cancelar reserva
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
