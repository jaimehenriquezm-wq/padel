import { Segmented } from '@/components/club-admin/common';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { MethodPicker } from '@/components/reservations/method-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { todayIso } from '@/lib/format';
import type { EnumValue, Option, SharedData } from '@/types';
import { useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';

export type CategoryOption = Option & { kind: 'fixed' | 'variable' };

export type ExpenseRow = {
    id: number;
    category: EnumValue;
    kind: EnumValue;
    description: string;
    amount: number;
    method: EnumValue;
    spent_on: string;
    created_by: string | null;
    from_cash: boolean;
    is_settlement: boolean;
};

const KINDS = [
    { value: 'fixed' as const, label: 'Fijo' },
    { value: 'variable' as const, label: 'Variable' },
];

const PLACEHOLDERS: Record<string, string> = {
    internet: 'Ej.: Internet fibra diciembre',
    electricity: 'Ej.: Cuenta de luz noviembre',
    water: 'Ej.: Cuenta de agua noviembre',
    rent: 'Ej.: Arriendo del galpón',
    salaries: 'Ej.: Sueldo recepción',
};

/**
 * Registrar o editar un gasto. Al elegir la categoría se sugiere si es fijo o variable.
 * `storeRoute` crea (POST); con `expense` edita vía `updateRoute` (PUT).
 */
export function ExpenseDialog({
    open,
    onOpenChange,
    categories,
    methods,
    date,
    storeRoute,
    updateRoute,
    expense,
    description = 'Si lo pagas con efectivo de la caja, se descuenta de lo que tienes por rendir.',
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    categories: CategoryOption[];
    methods: Option[];
    date?: string;
    storeRoute: string;
    updateRoute?: string;
    expense?: ExpenseRow | null;
    description?: string;
}) {
    const form = useForm({
        category: '',
        kind: 'variable' as 'fixed' | 'variable',
        description: '',
        amount: '' as number | '',
        method: 'transfer',
        spent_on: '',
    });

    useEffect(() => {
        if (!open) return;
        form.clearErrors();
        if (expense) {
            form.setData({
                category: expense.category.value,
                kind: expense.kind.value as 'fixed' | 'variable',
                description: expense.description,
                amount: expense.amount,
                method: expense.method.value,
                spent_on: expense.spent_on,
            });
        } else {
            const first = categories.find((c) => c.value === 'electricity') ?? categories[0];
            form.setData({
                category: first?.value ?? '',
                kind: first?.kind ?? 'variable',
                description: '',
                amount: '',
                method: 'transfer',
                spent_on: date ?? todayIso(),
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const close = (page: { props: unknown }) => {
        if (!(page.props as SharedData).flash?.error) onOpenChange(false);
    };
    const fixed = categories.filter((c) => c.kind === 'fixed');
    const variable = categories.filter((c) => c.kind === 'variable');

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const opts = { preserveScroll: true, preserveState: true, onSuccess: close };
                        if (expense && updateRoute) form.put(updateRoute, opts);
                        else form.post(storeRoute, opts);
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>{expense ? 'Editar gasto' : 'Registrar gasto'}</DialogTitle>
                        <DialogDescription>{description}</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Categoría" error={form.errors.category}>
                            <NativeSelect
                                value={form.data.category}
                                onChange={(e) => {
                                    const c = categories.find((x) => x.value === e.target.value);
                                    form.setData((d) => ({ ...d, category: e.target.value, kind: c?.kind ?? d.kind }));
                                }}
                            >
                                <optgroup label="Gastos fijos">
                                    {fixed.map((c) => (
                                        <option key={c.value} value={c.value}>
                                            {c.label}
                                        </option>
                                    ))}
                                </optgroup>
                                <optgroup label="Gastos variables">
                                    {variable.map((c) => (
                                        <option key={c.value} value={c.value}>
                                            {c.label}
                                        </option>
                                    ))}
                                </optgroup>
                            </NativeSelect>
                        </Field>
                        <Field label="Fecha" error={form.errors.spent_on}>
                            <Input type="date" value={form.data.spent_on} onChange={(e) => form.setData('spent_on', e.target.value)} />
                        </Field>
                    </div>
                    <Field
                        label="Tipo"
                        error={form.errors.kind}
                        hint={
                            form.data.kind === 'fixed'
                                ? 'Se repite cada mes por un monto parecido (internet, arriendo, sueldos).'
                                : 'Cambia según el uso del club (luz, agua, insumos).'
                        }
                    >
                        <Segmented value={form.data.kind} options={KINDS} onChange={(v) => form.setData('kind', v)} className="w-full" />
                    </Field>
                    <Field label="Descripción" error={form.errors.description}>
                        <Input
                            value={form.data.description}
                            onChange={(e) => form.setData('description', e.target.value)}
                            placeholder={PLACEHOLDERS[form.data.category] ?? 'Ej.: ampolletas cancha 2'}
                        />
                    </Field>
                    <Field label="Monto" error={form.errors.amount}>
                        <MoneyInput value={form.data.amount} onChange={(v) => form.setData('amount', v)} />
                    </Field>
                    <Field label="Pagado con" error={form.errors.method}>
                        <MethodPicker methods={methods} value={form.data.method} onChange={(v) => form.setData('method', v)} />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Volver
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.amount || !form.data.description.trim()}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {expense ? 'Guardar cambios' : 'Registrar gasto'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
