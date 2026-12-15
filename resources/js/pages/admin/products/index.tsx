import { EmptyState } from '@/components/padel/empty-state';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { StatCard } from '@/components/padel/stat-card';
import { MethodPicker } from '@/components/reservations/method-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import AdminLayout from '@/layouts/admin-layout';
import { clp } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, SharedData } from '@/types';
import { useForm } from '@inertiajs/react';
import { AlertTriangle, Boxes, History, Loader2, Package, PackagePlus, Pencil, Plus, ScanLine, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

type Product = {
    id: number;
    name: string;
    category: string;
    category_label: string;
    price: number;
    cost: number | null;
    track_stock: boolean;
    stock: number;
    min_stock: number | null;
    active: boolean;
    low: boolean;
    sold_30: number;
};

interface Props {
    products: Product[];
    stats: { active: number; low: number; stock_value: number; stock_cost: number };
    categories: Option[];
    methods: Option[];
    can: { manage: boolean; restock: boolean };
}

type Movement = {
    id: number;
    type: string;
    color: string;
    quantity: number;
    stock_after: number;
    note: string | null;
    user: string | null;
    at: string;
};

const closeUnlessError = (close: () => void) => (page: { props: unknown }) => {
    if (!(page.props as SharedData).flash?.error) close();
};

export default function ProductsIndex({ products, stats, categories, methods, can }: Props) {
    const [q, setQ] = useState('');
    const [category, setCategory] = useState('');
    const [onlyLow, setOnlyLow] = useState(false);
    const [editing, setEditing] = useState<Product | 'new' | null>(null);
    const [restocking, setRestocking] = useState<Product | null>(null);
    const [adjusting, setAdjusting] = useState<Product | null>(null);
    const [history, setHistory] = useState<Product | null>(null);

    const shown = useMemo(
        () =>
            products.filter(
                (p) =>
                    (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())) &&
                    (!category || p.category === category) &&
                    (!onlyLow || p.low),
            ),
        [products, q, category, onlyLow],
    );

    return (
        <AdminLayout title="Productos">
            <PageHeader
                eyebrow="Operación"
                title="Productos y stock"
                description="El catálogo de lo que se vende en el mesón. Al vender desde la caja se descuenta el stock solo."
                actions={
                    can.manage && (
                        <Button onClick={() => setEditing('new')}>
                            <Plus /> Nuevo producto
                        </Button>
                    )
                }
            />

            {products.length === 0 ? (
                <EmptyState
                    className="mt-6"
                    icon={Package}
                    title="Aún no hay productos"
                    description="Registra lo que vendes (pelotas, bebidas, grips, arriendo de paletas) con su precio. En la venta de mesón se eligen del catálogo y el stock se descuenta solo."
                    action={
                        can.manage && (
                            <Button onClick={() => setEditing('new')}>
                                <Plus /> Crear el primer producto
                            </Button>
                        )
                    }
                />
            ) : (
                <>
                    <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard label="Productos activos" value={stats.active} icon={Package} />
                        <StatCard
                            label="Con poco stock"
                            value={stats.low}
                            icon={AlertTriangle}
                            tone={stats.low ? 'warning' : 'success'}
                            hint={stats.low ? 'Reponer pronto' : 'Todo con stock'}
                        />
                        <StatCard label="Inventario a precio de venta" value={clp(stats.stock_value)} icon={Boxes} tone="ball" />
                        <StatCard
                            label="Inventario a costo"
                            value={stats.stock_cost ? clp(stats.stock_cost) : '—'}
                            icon={Boxes}
                            tone="muted"
                            hint={stats.stock_cost ? undefined : 'Anota el costo de cada producto para verlo'}
                        />
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-64">
                            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto…" className="pl-9" />
                        </div>
                        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
                            <option value="">Todas las categorías</option>
                            {categories.map((c) => (
                                <option key={c.value} value={c.value}>
                                    {c.label}
                                </option>
                            ))}
                        </NativeSelect>
                        <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                            <Switch checked={onlyLow} onCheckedChange={setOnlyLow} /> Solo poco stock
                        </label>
                    </div>

                    <div className="bg-card mt-4 overflow-hidden rounded-2xl border">
                        <div className="bg-muted/40 text-muted-foreground hidden grid-cols-[minmax(0,2fr)_8rem_8rem_9rem_minmax(0,14rem)] gap-3 border-b px-4 py-2 text-xs font-semibold tracking-wide uppercase md:grid">
                            <span>Producto</span>
                            <span className="text-right">Precio</span>
                            <span className="text-right">Stock</span>
                            <span className="text-right">Vendidos 30 días</span>
                            <span />
                        </div>
                        {shown.map((p) => (
                            <div
                                key={p.id}
                                className={cn(
                                    'grid gap-2 border-b px-4 py-3 last:border-0 md:grid-cols-[minmax(0,2fr)_8rem_8rem_9rem_minmax(0,14rem)] md:items-center md:gap-3',
                                    !p.active && 'opacity-55',
                                )}
                            >
                                <div className="min-w-0">
                                    <div className="truncate font-medium">{p.name}</div>
                                    <div className="text-muted-foreground text-xs">
                                        {p.category_label}
                                        {!p.active && ' · Inactivo'}
                                        {p.cost ? ` · costo ${clp(p.cost)}` : ''}
                                    </div>
                                </div>
                                <div className="tabular font-semibold md:text-right">{clp(p.price)}</div>
                                <div className="md:text-right">
                                    {p.track_stock ? (
                                        <span
                                            className={cn(
                                                'tabular inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-semibold',
                                                p.stock <= 0
                                                    ? 'bg-destructive/10 text-destructive'
                                                    : p.low
                                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200'
                                                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
                                            )}
                                            title={p.min_stock !== null ? `Mínimo: ${p.min_stock}` : undefined}
                                        >
                                            {p.stock <= 0 ? 'Agotado' : `${p.stock} u.`}
                                        </span>
                                    ) : (
                                        <span className="text-muted-foreground text-xs">Sin control</span>
                                    )}
                                </div>
                                <div className="tabular text-muted-foreground text-sm md:text-right">{p.sold_30}</div>
                                <div className="flex flex-wrap justify-end gap-1">
                                    {p.track_stock && can.restock && (
                                        <Button size="sm" variant="outline" onClick={() => setRestocking(p)}>
                                            <PackagePlus /> Ingresar
                                        </Button>
                                    )}
                                    {p.track_stock && can.manage && (
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            onClick={() => setAdjusting(p)}
                                            aria-label="Ajustar inventario"
                                            title="Ajustar inventario (conteo)"
                                        >
                                            <ScanLine />
                                        </Button>
                                    )}
                                    {p.track_stock && (
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            onClick={() => setHistory(p)}
                                            aria-label="Historial"
                                            title="Historial de movimientos"
                                        >
                                            <History />
                                        </Button>
                                    )}
                                    {can.manage && (
                                        <Button size="icon" variant="ghost" onClick={() => setEditing(p)} aria-label="Editar" title="Editar">
                                            <Pencil />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ))}
                        {shown.length === 0 && (
                            <p className="text-muted-foreground px-4 py-8 text-center text-sm">Ningún producto coincide con el filtro.</p>
                        )}
                    </div>
                </>
            )}

            <ProductDialog product={editing} onClose={() => setEditing(null)} categories={categories} />
            <RestockDialog product={restocking} onClose={() => setRestocking(null)} methods={methods} />
            <AdjustDialog product={adjusting} onClose={() => setAdjusting(null)} />
            <MovementsSheet product={history} onClose={() => setHistory(null)} />
        </AdminLayout>
    );
}

function ProductDialog({ product, onClose, categories }: { product: Product | 'new' | null; onClose: () => void; categories: Option[] }) {
    const isNew = product === 'new';
    const form = useForm({
        name: '',
        category: 'other',
        price: '' as number | '',
        cost: '' as number | '',
        track_stock: true as boolean,
        stock: '' as number | '',
        min_stock: '' as number | '',
        active: true as boolean,
    });

    useEffect(() => {
        if (!product) return;
        form.clearErrors();
        if (product === 'new') {
            form.setData({ name: '', category: 'other', price: '', cost: '', track_stock: true, stock: '', min_stock: '', active: true });
        } else {
            form.setData({
                name: product.name,
                category: product.category,
                price: product.price,
                cost: product.cost ?? '',
                track_stock: product.track_stock,
                stock: '',
                min_stock: product.min_stock ?? '',
                active: product.active,
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product]);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            price: d.price || 0,
            cost: d.cost === '' ? null : d.cost,
            min_stock: d.min_stock === '' ? null : d.min_stock,
            stock: d.stock === '' ? null : d.stock,
        }));
        const opts = { preserveScroll: true, onSuccess: closeUnlessError(onClose) };
        if (isNew) form.post(route('admin.products.store'), opts);
        else if (product) form.put(route('admin.products.update', product.id), opts);
    };

    return (
        <Dialog open={!!product} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>{isNew ? 'Nuevo producto' : 'Editar producto'}</DialogTitle>
                        <DialogDescription>El precio es el que se propone al vender; en la caja se puede ajustar.</DialogDescription>
                    </DialogHeader>
                    <Field label="Nombre" error={form.errors.name}>
                        <Input
                            value={form.data.name}
                            onChange={(e) => form.setData('name', e.target.value)}
                            placeholder="Ej.: Tubo de pelotas Head"
                            autoFocus
                        />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Categoría" error={form.errors.category}>
                            <NativeSelect
                                value={form.data.category}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    // Los arriendos no se agotan: al elegirlo en un producto nuevo se apaga el stock.
                                    form.setData((d) => ({ ...d, category: v, track_stock: isNew ? v !== 'rental' : d.track_stock }));
                                }}
                            >
                                {categories.map((c) => (
                                    <option key={c.value} value={c.value}>
                                        {c.label}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Precio de venta" error={form.errors.price}>
                            <MoneyInput value={form.data.price} onChange={(v) => form.setData('price', v)} />
                        </Field>
                    </div>
                    <Field
                        label="Costo unitario (opcional)"
                        error={form.errors.cost}
                        hint="Lo que te cuesta cada unidad. Sirve para valorizar el inventario y sugerir el gasto al reponer."
                    >
                        <MoneyInput value={form.data.cost} onChange={(v) => form.setData('cost', v)} />
                    </Field>
                    <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                        <span>
                            <span className="block text-sm font-medium">Controlar stock</span>
                            <span className="text-muted-foreground block text-xs">Apágalo en arriendos o servicios que no se agotan.</span>
                        </span>
                        <Switch checked={form.data.track_stock} onCheckedChange={(v) => form.setData('track_stock', v)} />
                    </label>
                    {form.data.track_stock && (
                        <div className="grid grid-cols-2 gap-3">
                            {isNew && (
                                <Field label="Stock inicial" error={form.errors.stock} hint="Unidades que tienes hoy.">
                                    <Input
                                        type="number"
                                        min={0}
                                        value={form.data.stock}
                                        onChange={(e) => form.setData('stock', e.target.value === '' ? '' : Number(e.target.value))}
                                    />
                                </Field>
                            )}
                            <Field label="Avisar con" error={form.errors.min_stock} hint="Se marca «poco stock» al llegar a esta cantidad.">
                                <Input
                                    type="number"
                                    min={0}
                                    value={form.data.min_stock}
                                    onChange={(e) => form.setData('min_stock', e.target.value === '' ? '' : Number(e.target.value))}
                                    placeholder="Ej.: 5"
                                />
                            </Field>
                        </div>
                    )}
                    {!isNew && (
                        <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                            <span>
                                <span className="block text-sm font-medium">Activo</span>
                                <span className="text-muted-foreground block text-xs">
                                    Inactivo: no aparece en la venta de mesón, pero conserva su historial.
                                </span>
                            </span>
                            <Switch checked={form.data.active} onCheckedChange={(v) => form.setData('active', v)} />
                        </label>
                    )}
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.name.trim()}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {isNew ? 'Crear producto' : 'Guardar'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function RestockDialog({ product, onClose, methods }: { product: Product | null; onClose: () => void; methods: Option[] }) {
    const [asExpense, setAsExpense] = useState(false);
    const form = useForm({ quantity: '' as number | '', note: '', expense_amount: '' as number | '', expense_method: 'transfer' });

    useEffect(() => {
        if (!product) return;
        form.clearErrors();
        form.setData({
            quantity: '',
            note: '',
            expense_amount: '',
            expense_method: methods.find((m) => m.value === 'transfer') ? 'transfer' : (methods[0]?.value ?? 'cash'),
        });
        setAsExpense(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product]);

    // Con costo conocido, el gasto se sugiere solo (cantidad × costo) mientras no se escriba otro monto.
    const suggested = product?.cost && form.data.quantity ? product.cost * Number(form.data.quantity) : '';

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!product) return;
        form.transform((d) => ({
            ...d,
            expense_amount: asExpense ? d.expense_amount || suggested || null : null,
            expense_method: asExpense ? d.expense_method : null,
        }));
        form.post(route('admin.products.restock', product.id), { preserveScroll: true, onSuccess: closeUnlessError(onClose) });
    };

    return (
        <Dialog open={!!product} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Ingresar mercadería</DialogTitle>
                        <DialogDescription>
                            {product?.name} · hoy hay {product?.stock ?? 0} u.
                        </DialogDescription>
                    </DialogHeader>
                    <Field label="Unidades que llegaron" error={form.errors.quantity}>
                        <Input
                            type="number"
                            min={1}
                            value={form.data.quantity}
                            onChange={(e) => form.setData('quantity', e.target.value === '' ? '' : Number(e.target.value))}
                            autoFocus
                        />
                    </Field>
                    <Field label="Nota (opcional)" error={form.errors.note}>
                        <Input
                            value={form.data.note}
                            onChange={(e) => form.setData('note', e.target.value)}
                            placeholder="Ej.: proveedor, n° de factura"
                        />
                    </Field>
                    <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                        <span>
                            <span className="block text-sm font-medium">Registrar la compra como gasto</span>
                            <span className="text-muted-foreground block text-xs">Queda en Finanzas como «Mercadería para venta».</span>
                        </span>
                        <Switch checked={asExpense} onCheckedChange={setAsExpense} />
                    </label>
                    {asExpense && (
                        <>
                            <Field
                                label="Monto pagado"
                                error={form.errors.expense_amount}
                                hint={suggested ? `Sugerido según el costo: ${clp(Number(suggested))}` : undefined}
                            >
                                <MoneyInput value={form.data.expense_amount || suggested} onChange={(v) => form.setData('expense_amount', v)} />
                            </Field>
                            <Field label="Pagado con" error={form.errors.expense_method}>
                                <MethodPicker
                                    methods={methods}
                                    value={form.data.expense_method}
                                    onChange={(v) => form.setData('expense_method', v)}
                                />
                            </Field>
                        </>
                    )}
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.quantity}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Ingresar {form.data.quantity || ''} u.
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function AdjustDialog({ product, onClose }: { product: Product | null; onClose: () => void }) {
    const form = useForm({ counted: '' as number | '', note: '' });

    useEffect(() => {
        if (!product) return;
        form.clearErrors();
        form.setData({ counted: product.stock, note: '' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product]);

    const diff = product && form.data.counted !== '' ? Number(form.data.counted) - product.stock : 0;

    return (
        <Dialog open={!!product} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (product)
                            form.post(route('admin.products.adjust', product.id), { preserveScroll: true, onSuccess: closeUnlessError(onClose) });
                    }}
                    className="grid gap-4"
                >
                    <DialogHeader>
                        <DialogTitle>Ajustar inventario</DialogTitle>
                        <DialogDescription>
                            Cuenta las unidades de {product?.name} y anota cuántas hay de verdad. El sistema registra la diferencia.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Según el sistema">
                            <div className="tabular bg-muted/40 flex h-10 items-center rounded-md border px-3 font-semibold">
                                {product?.stock ?? 0} u.
                            </div>
                        </Field>
                        <Field label="Contadas" error={form.errors.counted}>
                            <Input
                                type="number"
                                min={0}
                                value={form.data.counted}
                                onChange={(e) => form.setData('counted', e.target.value === '' ? '' : Number(e.target.value))}
                                autoFocus
                            />
                        </Field>
                    </div>
                    {diff !== 0 && (
                        <p className={cn('text-sm font-medium', diff < 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300')}>
                            {diff < 0 ? `Faltan ${-diff} unidades.` : `Sobran ${diff} unidades.`}
                        </p>
                    )}
                    <Field label="Motivo" error={form.errors.note}>
                        <Input
                            value={form.data.note}
                            onChange={(e) => form.setData('note', e.target.value)}
                            placeholder="Ej.: conteo semanal, producto dañado, consumo interno"
                        />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing || form.data.counted === '' || !form.data.note.trim()}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            Guardar conteo
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function MovementsSheet({ product, onClose }: { product: Product | null; onClose: () => void }) {
    const [items, setItems] = useState<Movement[] | null>(null);

    useEffect(() => {
        if (!product) return;
        setItems(null);
        fetch(route('admin.products.movements', product.id), { headers: { Accept: 'application/json' } })
            .then((r) => r.json())
            .then(setItems)
            .catch(() => setItems([]));
    }, [product]);

    return (
        <Sheet open={!!product} onOpenChange={(v) => !v && onClose()}>
            <SheetContent className="w-full overflow-y-auto sm:max-w-md">
                <SheetHeader>
                    <SheetTitle>Historial de {product?.name}</SheetTitle>
                    <SheetDescription>Últimos 50 movimientos. Hoy hay {product?.stock ?? 0} u.</SheetDescription>
                </SheetHeader>
                <div className="grid gap-2 px-4 pb-6">
                    {items === null && (
                        <div className="text-muted-foreground flex items-center gap-2 py-6 text-sm">
                            <Loader2 className="size-4 animate-spin" /> Cargando…
                        </div>
                    )}
                    {items?.length === 0 && <p className="text-muted-foreground py-6 text-sm">Sin movimientos todavía.</p>}
                    {items?.map((m) => (
                        <div key={m.id} className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2">
                            <div className="min-w-0">
                                <div className="text-sm font-medium">{m.type}</div>
                                <div className="text-muted-foreground text-xs">
                                    {m.at}
                                    {m.user && ` · ${m.user}`}
                                </div>
                                {m.note && <div className="text-muted-foreground mt-0.5 text-xs">{m.note}</div>}
                            </div>
                            <div className="text-right">
                                <div
                                    className={cn(
                                        'tabular font-semibold',
                                        m.quantity < 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300',
                                    )}
                                >
                                    {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                                </div>
                                <div className="tabular text-muted-foreground text-xs">quedan {m.stock_after}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </SheetContent>
        </Sheet>
    );
}
