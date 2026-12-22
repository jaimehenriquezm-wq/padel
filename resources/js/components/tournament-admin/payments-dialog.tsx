import { Field, MoneyInput } from '@/components/padel/field';
import { maxQty, ProductPicker } from '@/components/padel/product-picker';
import { MethodPicker } from '@/components/reservations/method-picker';
import { NoProductsHint } from '@/components/reservations/reservation-sheet';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useCan } from '@/layouts/admin-layout';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Registration, Tournament, UserBrief } from '@/types';
import { router, useForm } from '@inertiajs/react';
import { Banknote, Download, Loader2, MessageCircle, Percent, Search, ShoppingBag, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PayDialog } from './registrations-panel';
import { ACTIVE_REG, type CatalogProduct, type CategoryData } from './types';

type Filter = 'owed' | 'paid' | 'discount' | 'all';

/** Número chileno para wa.me: 9 dígitos → 569…; con código de país se deja tal cual. */
function waNumber(phone: string | null | undefined): string | null {
    const d = (phone ?? '').replace(/\D+/g, '');
    if (d.length < 8) return null;
    if (d.length === 9 && d.startsWith('9')) return '56' + d;
    if (d.length === 8) return '569' + d;
    return d;
}

/**
 * Planilla de pagos del torneo: todas las parejas de todas las categorías, quién pagó y quién debe.
 * Se cobra desde aquí mismo y se puede recordar el pago por WhatsApp o descargar la planilla.
 */
export function PaymentsDialog({
    open,
    onOpenChange,
    tournament,
    categories,
    methods,
    products = [],
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    categories: CategoryData[];
    methods: Option[];
    products?: CatalogProduct[];
}) {
    const can = useCan();
    const [adding, setAdding] = useState<Registration | null>(null);
    const [payingExtras, setPayingExtras] = useState<Registration | null>(null);
    const [filter, setFilter] = useState<Filter>('owed');
    const [q, setQ] = useState('');
    const [paying, setPaying] = useState<Registration | null>(null);
    const [discounting, setDiscounting] = useState<Registration | null>(null);

    const rows = useMemo(
        () =>
            categories.flatMap((c) => c.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).map((r) => ({ reg: r, category: c.name }))),
        [categories],
    );
    const total = rows.reduce((s, r) => s + r.reg.price, 0);
    const discounts = rows.reduce((s, r) => s + (r.reg.discount ?? 0), 0);
    const paid = rows.reduce((s, r) => s + r.reg.paid, 0);
    const owed = rows.reduce((s, r) => s + Math.max(r.reg.balance, 0), 0);
    const owedCount = rows.filter((r) => r.reg.balance > 0 || (r.reg.extras_due ?? 0) > 0).length;
    const extrasDue = rows.reduce((s, r) => s + (r.reg.extras_due ?? 0), 0);

    const needle = q.trim().toLowerCase();
    const visible = rows.filter(
        ({ reg, category }) =>
            (filter === 'all' ||
                (filter === 'owed'
                    ? reg.balance > 0 || (reg.extras_due ?? 0) > 0
                    : filter === 'discount'
                      ? (reg.discount ?? 0) > 0
                      : reg.balance <= 0 && !(reg.extras_due ?? 0))) &&
            (!needle || `${reg.full_name} ${category}`.toLowerCase().includes(needle)),
    );

    const reminder = (p: UserBrief, reg: Registration, category: string) => {
        const n = waNumber(p.phone);
        if (!n) return null;
        const text =
            `Hola ${p.name.split(' ')[0]}, te escribimos de ${tournament.name}. ` +
            `Tienen pendiente ${clp(reg.balance)} de la inscripción en ${category}.` +
            (tournament.payment_info ? ` Cómo pagar: ${tournament.payment_info}` : '') +
            ' ¡Gracias!';
        return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
    };

    const download = () => {
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
        const lines = [
            [
                'Categoría',
                'Jugador 1',
                'Teléfono 1',
                'Jugador 2',
                'Teléfono 2',
                'Valor',
                'Rebaja',
                'Motivo rebaja',
                'A pagar',
                'Pagado',
                'Saldo',
                'Estado',
                'Consumos',
                'Consumos por cobrar',
            ]
                .map(esc)
                .join(';'),
            ...rows.map(({ reg, category }) =>
                [
                    category,
                    reg.player1?.name ?? '',
                    reg.player1?.phone ?? '',
                    reg.player2?.name ?? (reg.looking_for_partner ? 'Busca pareja' : ''),
                    reg.player2?.phone ?? '',
                    reg.price,
                    reg.discount ?? 0,
                    reg.discount_reason ?? '',
                    reg.amount_due ?? reg.price,
                    reg.paid,
                    Math.max(reg.balance, 0),
                    reg.balance > 0 ? (reg.paid > 0 ? 'Abonado' : 'Por pagar') : 'Pagado',
                    (reg.extras ?? []).map((e) => `${e.quantity} × ${e.concept} (${e.player ?? ''}) ${e.total}`).join(' | '),
                    reg.extras_due ?? 0,
                ]
                    .map(esc)
                    .join(';'),
            ),
        ];
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `pagos-${tournament.slug}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="font-display text-xl">Pagos de inscripciones</DialogTitle>
                        <DialogDescription>
                            Quién pagó y quién debe en todas las categorías. Cobra desde aquí o recuérdales por WhatsApp.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-3 gap-2">
                        <Stat label={discounts > 0 ? `Total · rebajas ${clp(discounts)}` : 'Total inscripciones'} value={clp(total - discounts)} />
                        <Stat label="Pagado" value={clp(paid)} tone="good" />
                        <Stat
                            label={`Por cobrar · ${owedCount} ${owedCount === 1 ? 'pareja' : 'parejas'}${extrasDue > 0 ? ` · consumos ${clp(extrasDue)}` : ''}`}
                            value={clp(owed + extrasDue)}
                            tone={owed + extrasDue > 0 ? 'bad' : undefined}
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="bg-muted inline-flex rounded-full p-1 text-sm">
                            {(
                                [
                                    ['owed', 'Por cobrar'],
                                    ['paid', 'Pagados'],
                                    ['discount', 'Con rebaja'],
                                    ['all', 'Todos'],
                                ] as [Filter, string][]
                            ).map(([k, label]) => (
                                <button
                                    key={k}
                                    type="button"
                                    onClick={() => setFilter(k)}
                                    className={cn(
                                        'rounded-full px-3 py-1 font-semibold',
                                        filter === k ? 'bg-background shadow-sm' : 'text-muted-foreground',
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <div className="relative min-w-40 flex-1">
                            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar jugador…" className="pl-9" />
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={download} disabled={!rows.length}>
                            <Download /> Descargar planilla
                        </Button>
                    </div>

                    <div className="divide-y rounded-2xl border">
                        {visible.length === 0 && (
                            <div className="text-muted-foreground p-6 text-center text-sm">
                                {rows.length > 0 && total === 0
                                    ? 'Este torneo no tiene valor de inscripción: no hay nada que cobrar.'
                                    : filter === 'owed' && rows.length
                                      ? '¡Nadie debe! Todas las inscripciones están pagadas.'
                                      : 'No hay inscripciones para mostrar.'}
                            </div>
                        )}
                        {visible.map(({ reg, category }) => {
                            const players = [reg.player1, reg.player2].filter(Boolean) as UserBrief[];
                            return (
                                <div key={reg.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{category}</div>
                                        <div className="font-semibold">{reg.full_name || reg.name}</div>
                                        <div className="text-muted-foreground text-xs">
                                            {players
                                                .map((p) => p.phone)
                                                .filter(Boolean)
                                                .join(' · ') || 'Sin teléfono'}
                                        </div>
                                    </div>
                                    <div className="text-right text-sm">
                                        <div className="tabular font-bold">
                                            {reg.balance > 0 ? (
                                                <span className="text-rose-600">Debe {clp(reg.balance)}</span>
                                            ) : (
                                                <span className="text-emerald-600">Pagado</span>
                                            )}
                                        </div>
                                        <div className="text-muted-foreground tabular text-xs">
                                            {clp(reg.paid)} de {clp(reg.amount_due ?? reg.price)}
                                        </div>
                                        {(reg.discount ?? 0) > 0 && (
                                            <div className="text-xs text-sky-700" title={reg.discount_reason ?? undefined}>
                                                Rebaja {clp(reg.discount ?? 0)}
                                                {reg.discount_reason ? ` · ${reg.discount_reason}` : ''}
                                            </div>
                                        )}
                                        {(reg.extras_due ?? 0) > 0 && (
                                            <div className="text-xs font-semibold text-amber-600">+ consumos {clp(reg.extras_due ?? 0)}</div>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {reg.balance > 0 &&
                                            players.map((p) => {
                                                const href = reminder(p, reg, category);
                                                return href ? (
                                                    <Button key={p.id} asChild size="sm" variant="ghost" className="h-8 px-2 text-[#128C7E]">
                                                        <a href={href} target="_blank" rel="noreferrer" title={`Recordar a ${p.name} por WhatsApp`}>
                                                            <MessageCircle /> <span className="hidden sm:inline">{p.short}</span>
                                                        </a>
                                                    </Button>
                                                ) : null;
                                            })}
                                        {can('reservations.discount') && reg.price > 0 && (
                                            <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setDiscounting(reg)}>
                                                <Percent /> <span className="hidden sm:inline">Rebaja</span>
                                            </Button>
                                        )}
                                        {can('payments.collect') && (
                                            <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setAdding(reg)}>
                                                <ShoppingBag /> <span className="hidden sm:inline">Consumo</span>
                                            </Button>
                                        )}
                                        {reg.balance > 0 && can('payments.collect') && (
                                            <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={() => setPaying(reg)}>
                                                <Banknote /> Cobrar
                                            </Button>
                                        )}
                                        {(reg.extras_due ?? 0) > 0 && can('payments.collect') && (
                                            <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={() => setPayingExtras(reg)}>
                                                <Banknote /> Cobrar consumos
                                            </Button>
                                        )}
                                    </div>
                                    {(reg.extras ?? []).length > 0 && <ExtrasList reg={reg} canRefund={can('payments.refund')} />}
                                </div>
                            );
                        })}
                    </div>
                </DialogContent>
            </Dialog>
            <PayDialog reg={paying} onClose={() => setPaying(null)} methods={methods} />
            <Dialog open={!!adding} onOpenChange={(v) => !v && setAdding(null)}>
                <DialogContent className="sm:max-w-md">
                    {adding && <AddExtraForm key={adding.id} reg={adding} products={products} onClose={() => setAdding(null)} />}
                </DialogContent>
            </Dialog>
            <Dialog open={!!payingExtras} onOpenChange={(v) => !v && setPayingExtras(null)}>
                <DialogContent className="sm:max-w-sm">
                    {payingExtras && (
                        <PayExtrasForm
                            key={payingExtras.id}
                            reg={categories.flatMap((c) => c.registrations).find((r) => r.id === payingExtras.id) ?? payingExtras}
                            methods={methods}
                            onClose={() => setPayingExtras(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>
            <Dialog open={!!discounting} onOpenChange={(v) => !v && setDiscounting(null)}>
                <DialogContent className="sm:max-w-sm">
                    {discounting && <DiscountForm key={discounting.id} reg={discounting} onClose={() => setDiscounting(null)} />}
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Consumos anotados a la pareja, con quitar (si no se ha pagado) o anular su pago. */
function ExtrasList({ reg, canRefund }: { reg: Registration; canRefund: boolean }) {
    const [busy, setBusy] = useState<number | null>(null);
    const run = (id: number, method: 'post' | 'delete', url: string) =>
        router.visit(url, { method, preserveScroll: true, preserveState: true, onStart: () => setBusy(id), onFinish: () => setBusy(null) });
    return (
        <ul className="bg-muted/30 w-full divide-y rounded-xl border text-xs">
            {(reg.extras ?? []).map((e) => (
                <li key={e.id} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">
                            {e.quantity} × {e.concept}
                        </span>
                        {e.player && <span className="text-muted-foreground"> · {e.player}</span>}
                    </span>
                    <span className={cn('font-semibold', e.balance > 0 ? 'text-amber-600' : 'text-emerald-600')}>
                        {e.balance > 0 ? 'Por cobrar' : 'Pagado'}
                    </span>
                    <span className="tabular w-16 text-right font-semibold">{clp(e.total)}</span>
                    {e.paid === 0 ? (
                        <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-6"
                            title="Quitar consumo"
                            disabled={busy === e.id}
                            onClick={() => run(e.id, 'delete', route('admin.registrations.extras.destroy', { registration: reg.id, sale: e.id }))}
                        >
                            <Trash2 className="size-3.5" />
                        </Button>
                    ) : canRefund ? (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5 text-[11px]"
                            title="Anular el pago de este consumo"
                            disabled={busy === e.id}
                            onClick={() => run(e.id, 'post', route('admin.registrations.extras.void', { registration: reg.id, sale: e.id }))}
                        >
                            <Undo2 className="size-3" /> Anular pago
                        </Button>
                    ) : (
                        <span className="w-6" />
                    )}
                </li>
            ))}
        </ul>
    );
}

/** Anotar un consumo a uno de los jugadores de la pareja. */
function AddExtraForm({ reg, products, onClose }: { reg: Registration; products: CatalogProduct[]; onClose: () => void }) {
    const form = useForm({ product_id: null as number | null, quantity: 1, player: 1 });
    const { data, setData, processing } = form;
    const product = products.find((p) => p.id === data.product_id);
    const players = [reg.player1, reg.player2].filter(Boolean) as UserBrief[];
    return (
        <>
            <DialogHeader>
                <DialogTitle className="font-display text-xl">Anotar consumo</DialogTitle>
                <DialogDescription className="break-words">{reg.full_name || reg.name}</DialogDescription>
            </DialogHeader>
            <form
                className="grid gap-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    form.post(route('admin.registrations.extras.store', { registration: reg.id }), {
                        preserveScroll: true,
                        preserveState: true,
                        onSuccess: (page) => {
                            if (!(page.props.flash as { error?: string | null })?.error) onClose();
                        },
                    });
                }}
            >
                {products.length === 0 && <NoProductsHint />}
                <Field label="¿A quién?">
                    <div className="grid grid-cols-2 gap-2">
                        {players.map((p, i) => (
                            <Button
                                key={p.id}
                                type="button"
                                variant={data.player === i + 1 ? 'default' : 'outline'}
                                className="h-auto min-h-10 min-w-0 px-3 py-2 text-sm leading-tight whitespace-normal"
                                onClick={() => setData('player', i + 1)}
                                title={p.name}
                            >
                                <span className="line-clamp-2 break-words">{p.name}</span>
                            </Button>
                        ))}
                    </div>
                </Field>
                <Field label="Producto">
                    <ProductPicker
                        products={products}
                        value={data.product_id}
                        onChange={(id) => setData((d) => ({ ...d, product_id: id, quantity: 1 }))}
                        autoFocus
                    />
                </Field>
                <Field label="Cantidad">
                    <Input
                        className="w-24"
                        type="number"
                        min={1}
                        max={maxQty(product)}
                        value={data.quantity}
                        onChange={(e) => setData('quantity', Math.min(maxQty(product), Math.max(1, Number(e.target.value) || 1)))}
                    />
                </Field>
                <DialogFooter className="gap-2">
                    <Button type="button" variant="outline" onClick={onClose}>
                        Volver
                    </Button>
                    <Button type="submit" disabled={processing || !data.product_id}>
                        Anotar {product ? clp(product.price * data.quantity) : ''}
                    </Button>
                </DialogFooter>
            </form>
        </>
    );
}

/** Cobrar los consumos pendientes de la pareja (de uno o de ambos). */
function PayExtrasForm({ reg, methods, onClose }: { reg: Registration; methods: Option[]; onClose: () => void }) {
    const [method, setMethod] = useState(methods[0]?.value ?? 'cash');
    const [who, setWho] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const pending = (reg.extras ?? []).filter((e) => e.balance > 0);
    const players = [reg.player1, reg.player2].filter(Boolean) as UserBrief[];
    const total = pending.filter((e) => !who || e.user_id === who).reduce((s, e) => s + e.balance, 0);
    return (
        <>
            <DialogHeader>
                <DialogTitle className="font-display text-xl">Cobrar consumos</DialogTitle>
                <DialogDescription className="break-words">{reg.full_name || reg.name}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4">
                {players.length > 1 && (
                    <div className="bg-muted inline-flex rounded-full p-1 text-sm">
                        {[{ id: null as number | null, name: 'Ambos' }, ...players].map((p) => (
                            <button
                                key={p.id ?? 0}
                                type="button"
                                onClick={() => setWho(p.id)}
                                className={cn(
                                    'flex-1 rounded-full px-3 py-1 font-semibold',
                                    who === p.id ? 'bg-background shadow-sm' : 'text-muted-foreground',
                                )}
                            >
                                {p.name.split(' ')[0]}
                            </button>
                        ))}
                    </div>
                )}
                <ul className="divide-y rounded-xl border text-sm">
                    {pending
                        .filter((e) => !who || e.user_id === who)
                        .map((e) => (
                            <li key={e.id} className="flex justify-between gap-2 px-3 py-1.5">
                                <span>
                                    {e.quantity} × {e.concept}
                                    {e.player && <span className="text-muted-foreground"> · {e.player.split(' ')[0]}</span>}
                                </span>
                                <span className="tabular font-semibold">{clp(e.balance)}</span>
                            </li>
                        ))}
                </ul>
                <MethodPicker methods={methods} value={method} onChange={setMethod} />
                <DialogFooter className="gap-2">
                    <Button type="button" variant="outline" onClick={onClose}>
                        Volver
                    </Button>
                    <Button
                        type="button"
                        disabled={busy || total === 0}
                        onClick={() =>
                            router.post(
                                route('admin.registrations.extras.pay', { registration: reg.id }),
                                { method, user_id: who },
                                {
                                    preserveScroll: true,
                                    preserveState: true,
                                    onStart: () => setBusy(true),
                                    onFinish: () => setBusy(false),
                                    onSuccess: (page) => {
                                        if (!(page.props.flash as { error?: string | null })?.error) onClose();
                                    },
                                },
                            )
                        }
                    >
                        {busy && <Loader2 className="animate-spin" />}
                        Cobrar {clp(total)}
                    </Button>
                </DialogFooter>
            </div>
        </>
    );
}

/** Rebaja de una inscripción: monto y motivo (0 = quitar la rebaja). */
function DiscountForm({ reg, onClose }: { reg: Registration; onClose: () => void }) {
    const form = useForm({ discount: (reg.discount ?? 0) as number | '', discount_reason: reg.discount_reason ?? '' });
    const { data, setData, errors, processing } = form;
    const amount = Number(data.discount || 0);
    return (
        <>
            <DialogHeader>
                <DialogTitle className="font-display text-xl">Rebaja</DialogTitle>
                <DialogDescription>
                    {reg.full_name || reg.name} · valor {clp(reg.price)}
                </DialogDescription>
            </DialogHeader>
            <form
                className="grid gap-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    form.transform((d) => ({ discount: d.discount === '' ? 0 : d.discount, discount_reason: d.discount_reason }));
                    form.post(route('admin.registrations.discount', { registration: reg.id }), {
                        preserveScroll: true,
                        preserveState: true,
                        onSuccess: (page) => {
                            if (!(page.props.flash as { error?: string | null })?.error) onClose();
                        },
                    });
                }}
            >
                <Field label="Monto de la rebaja" error={errors.discount} hint={`Quedan por pagar ${clp(Math.max(0, reg.price - amount))} en total.`}>
                    <MoneyInput value={data.discount} onChange={(v) => setData('discount', v)} autoFocus />
                </Field>
                <Field label="Motivo" error={errors.discount_reason}>
                    <Textarea
                        rows={2}
                        value={data.discount_reason}
                        onChange={(e) => setData('discount_reason', e.target.value)}
                        placeholder="Ej.: socio, profesor, segunda categoría, cortesía"
                    />
                </Field>
                <DialogFooter className="gap-2">
                    {(reg.discount ?? 0) > 0 && (
                        <Button
                            type="button"
                            variant="ghost"
                            className="text-destructive mr-auto"
                            disabled={processing}
                            onClick={() => {
                                setData({ discount: 0, discount_reason: '' });
                                form.transform(() => ({ discount: 0, discount_reason: '' }));
                                form.post(route('admin.registrations.discount', { registration: reg.id }), {
                                    preserveScroll: true,
                                    preserveState: true,
                                    onSuccess: onClose,
                                });
                            }}
                        >
                            Quitar rebaja
                        </Button>
                    )}
                    <Button type="button" variant="outline" onClick={onClose}>
                        Volver
                    </Button>
                    <Button type="submit" disabled={processing}>
                        Guardar rebaja
                    </Button>
                </DialogFooter>
            </form>
        </>
    );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
    return (
        <div className="bg-muted/40 rounded-2xl border p-3">
            <div className="text-muted-foreground text-xs font-semibold">{label}</div>
            <div
                className={cn(
                    'font-display tabular mt-0.5 text-lg font-bold',
                    tone === 'good' && 'text-emerald-600',
                    tone === 'bad' && 'text-rose-600',
                )}
            >
                {value}
            </div>
        </div>
    );
}
