import { Avatar, SwitchRow } from '@/components/club-admin/common';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { PageHeader, SectionTitle } from '@/components/padel/page-header';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout from '@/layouts/admin-layout';
import { addDaysIso, clp, num, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { router, useForm } from '@inertiajs/react';
import {
    CalendarRange,
    Clock,
    Coins,
    FileText,
    GraduationCap,
    HandCoins,
    Percent,
    Plus,
    Receipt,
    Save,
    Settings2,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { useState } from 'react';

interface Profile {
    pay_mode: string;
    pay_mode_label: string;
    rate: number;
    percentage: number | null;
    class_price: number;
    bank_details: string | null;
    active: boolean;
}

interface Coach {
    photo: string | null;
    id: number;
    name: string;
    phone: string | null;
    email: string | null;
    profile: Profile | null;
    period: { classes: number; hours: number; days: number; amount: number; charged: number };
}

interface Group {
    id: number;
    name: string;
    level: string | null;
    coach: string | null;
    court: string | null;
    weekday: number;
    start_time: string;
    duration_minutes: number;
    students: { id: number; name: string }[];
    capacity: number | null;
    price_per_session: number;
    starts_on: string;
    ends_on: string | null;
}

interface Settlement {
    id: number;
    coach: string;
    period: string;
    hours: number;
    classes: number;
    amount: number;
    adjustments: number;
    adjustments_note: string | null;
    total: number;
    status: string;
    status_label: string;
    paid_at: string | null;
    method: string | null;
    paid_by: string | null;
}

interface Props {
    from: string;
    to: string;
    coaches: Coach[];
    groups: Group[];
    settlements: Settlement[];
    pay_modes: Record<string, string>;
    courts: { id: number; name: string }[];
    methods: { value: string; label: string }[];
}

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Qué significa cada modalidad, para el dueño. */
const MODE_HELP: Record<string, { help: string; rateLabel?: string; usesPercentage?: boolean }> = {
    hourly: { help: 'El club le paga un monto por cada hora de clase dictada.', rateLabel: 'Valor por hora' },
    per_day: { help: 'El club le paga un monto fijo por cada día en que hizo al menos una clase.', rateLabel: 'Valor por día' },
    per_class: { help: 'El club le paga un monto fijo por cada clase o partido, sin importar la duración.', rateLabel: 'Valor por clase' },
    percentage: { help: 'El profesor recibe un porcentaje de lo que el club cobra por la clase.', usesPercentage: true },
    court_rent: { help: 'El profesor arrienda la cancha y cobra directo a sus alumnos: el club no le paga, es él quien paga la cancha.' },
};

function rateText(p: Profile | null) {
    if (!p) return 'Sin tarifa configurada';
    if (p.pay_mode === 'percentage') return `${num(p.percentage ?? 0)}% de lo cobrado`;
    if (p.pay_mode === 'court_rent') return 'Paga la cancha al club';
    const unit = p.pay_mode === 'hourly' ? 'hora' : p.pay_mode === 'per_day' ? 'día' : 'clase';
    return `${clp(p.rate)} por ${unit}`;
}

export default function CoachesIndex({ from, to, coaches, groups, settlements, pay_modes, courts, methods }: Props) {
    const [period, setPeriod] = useState({ desde: from, hasta: to });
    const [profileOf, setProfileOf] = useState<Coach | null>(null);
    const [settleOf, setSettleOf] = useState<Coach | null | 'any'>(null);
    const [newGroup, setNewGroup] = useState(false);
    const [payOf, setPayOf] = useState<Settlement | null>(null);

    const applyPeriod = (p: { desde: string; hasta: string }) => {
        setPeriod(p);
        router.get(route('admin.coaches.index'), p, { preserveState: true, preserveScroll: true, replace: true });
    };

    const totalOwed = coaches.reduce((s, c) => s + c.period.amount, 0);
    const totalClasses = coaches.reduce((s, c) => s + c.period.classes, 0);
    const totalHours = coaches.reduce((s, c) => s + c.period.hours, 0);
    const pending = settlements.filter((s) => s.status !== 'paid').reduce((s, x) => s + x.total, 0);

    const monthStart = todayIso().slice(0, 8) + '01';
    const prevMonthEnd = addDaysIso(monthStart, -1);
    const prevMonthStart = prevMonthEnd.slice(0, 8) + '01';
    const presets = [
        { label: 'Este mes', desde: monthStart, hasta: todayIso() },
        { label: 'Mes anterior', desde: prevMonthStart, hasta: prevMonthEnd },
        { label: 'Últimos 7 días', desde: addDaysIso(todayIso(), -6), hasta: todayIso() },
    ];

    return (
        <AdminLayout title="Profesores">
            <PageHeader
                eyebrow="Gestión"
                title="Profesores"
                description="Cuánto ganan, qué clases dictan y sus liquidaciones."
                actions={
                    <>
                        <Button variant="outline" onClick={() => setNewGroup(true)}>
                            <Users /> Nuevo grupo / escuela
                        </Button>
                        <Button onClick={() => setSettleOf('any')} disabled={!coaches.length}>
                            <Receipt /> Liquidar
                        </Button>
                    </>
                }
            />

            {/* Periodo */}
            <div className="bg-card mt-6 flex flex-col gap-3 rounded-2xl border p-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2">
                    <CalendarRange className="text-muted-foreground ml-1 size-4" />
                    <Input
                        type="date"
                        value={period.desde}
                        max={period.hasta}
                        onChange={(e) => applyPeriod({ ...period, desde: e.target.value })}
                        className="h-9 w-[9.5rem]"
                    />
                    <span className="text-muted-foreground">a</span>
                    <Input
                        type="date"
                        value={period.hasta}
                        min={period.desde}
                        onChange={(e) => applyPeriod({ ...period, hasta: e.target.value })}
                        className="h-9 w-[9.5rem]"
                    />
                </div>
                <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
                    {presets.map((p) => {
                        const on = p.desde === period.desde && p.hasta === period.hasta;
                        return (
                            <button
                                type="button"
                                key={p.label}
                                onClick={() => applyPeriod({ desde: p.desde, hasta: p.hasta })}
                                className={cn(
                                    'h-8 shrink-0 rounded-full border px-3 text-xs font-medium transition',
                                    on ? 'border-court bg-court dark:bg-primary text-white' : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {p.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="A pagar en el periodo" value={clp(totalOwed)} icon={HandCoins} tone="warning" />
                <StatCard label="Clases" value={num(totalClasses)} icon={GraduationCap} />
                <StatCard label="Horas dictadas" value={num(totalHours)} icon={Clock} tone="ball" />
                <StatCard label="Liquidaciones por pagar" value={clp(pending)} icon={Wallet} tone={pending ? 'danger' : 'muted'} />
            </div>

            {/* Profesores */}
            <SectionTitle className="mt-8">Equipo de profesores</SectionTitle>
            {coaches.length === 0 ? (
                <EmptyState
                    icon={GraduationCap}
                    title="No hay profesores"
                    description="Asigna el rol «Profesor» a un jugador desde su ficha para que aparezca aquí."
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {coaches.map((c) => (
                        <div
                            key={c.id}
                            className={cn('bg-card flex flex-col rounded-2xl border p-5 shadow-xs', c.profile && !c.profile.active && 'opacity-60')}
                        >
                            <div className="flex items-start gap-3">
                                <Avatar id={c.id} name={c.name} photo={c.photo} className="size-12" />
                                <div className="min-w-0 flex-1">
                                    <div className="font-display truncate text-lg font-bold">{c.name}</div>
                                    <div className="text-muted-foreground truncate text-xs">{c.phone ?? c.email ?? 'Sin contacto'}</div>
                                </div>
                                {c.profile ? (
                                    <EnumBadge
                                        tone={c.profile.pay_mode === 'percentage' ? 'warning' : c.profile.pay_mode === 'court_rent' ? 'gray' : 'info'}
                                    >
                                        {c.profile.pay_mode_label}
                                    </EnumBadge>
                                ) : (
                                    <EnumBadge tone="danger">Sin tarifa</EnumBadge>
                                )}
                            </div>
                            <div className="mt-3 text-sm font-medium">{rateText(c.profile)}</div>
                            <div className="bg-muted/50 mt-4 grid grid-cols-3 gap-2 rounded-xl p-3 text-center">
                                <div>
                                    <div className="tabular font-display text-lg font-bold">{c.period.classes}</div>
                                    <div className="text-muted-foreground text-[11px]">clases</div>
                                </div>
                                <div>
                                    <div className="tabular font-display text-lg font-bold">{num(c.period.hours)}</div>
                                    <div className="text-muted-foreground text-[11px]">horas</div>
                                </div>
                                <div>
                                    <div className="tabular font-display text-lg font-bold">{c.period.days}</div>
                                    <div className="text-muted-foreground text-[11px]">días</div>
                                </div>
                            </div>
                            <div className="mt-4 flex items-end justify-between gap-2">
                                <div>
                                    <div className="text-muted-foreground text-xs">
                                        {c.profile?.pay_mode === 'court_rent' ? 'Cobrado por canchas' : 'Le corresponde'}
                                    </div>
                                    <div className="tabular font-display text-2xl font-bold">
                                        {clp(c.profile?.pay_mode === 'court_rent' ? c.period.charged : c.period.amount)}
                                    </div>
                                    {c.period.charged > 0 && c.profile?.pay_mode !== 'court_rent' && (
                                        <div className="text-muted-foreground text-[11px]">Clases cobradas: {clp(c.period.charged)}</div>
                                    )}
                                </div>
                            </div>
                            <div className="mt-4 flex gap-2 border-t pt-4">
                                <Button variant="outline" size="sm" className="flex-1" onClick={() => setProfileOf(c)}>
                                    <Settings2 /> Tarifa
                                </Button>
                                <Button size="sm" className="flex-1" onClick={() => setSettleOf(c)} disabled={c.profile?.pay_mode === 'court_rent'}>
                                    <Receipt /> Liquidar
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="mt-8 grid gap-6 xl:grid-cols-5">
                {/* Liquidaciones */}
                <div className="bg-card overflow-hidden rounded-2xl border xl:col-span-3">
                    <div className="border-b px-5 py-4 font-bold">Liquidaciones</div>
                    {settlements.length === 0 ? (
                        <EmptyState
                            icon={FileText}
                            title="Sin liquidaciones"
                            description="Genera una con el botón «Liquidar» al cierre del periodo."
                            className="m-5"
                        />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="tabular w-full min-w-[560px] text-sm">
                                <thead>
                                    <tr className="bg-muted/40 text-muted-foreground border-b text-left text-[11px] tracking-wide uppercase">
                                        <th className="px-5 py-2.5">Profesor</th>
                                        <th className="px-3 py-2.5">Clases</th>
                                        <th className="px-3 py-2.5 text-right">Total</th>
                                        <th className="px-5 py-2.5 text-right">Estado</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {settlements.map((s) => (
                                        <tr key={s.id}>
                                            <td className="px-5 py-3">
                                                <div className="font-semibold">{s.coach}</div>
                                                <div className="text-muted-foreground text-xs">{s.period}</div>
                                            </td>
                                            <td className="text-muted-foreground px-3 py-3">
                                                {s.classes} · {num(s.hours)} h
                                            </td>
                                            <td className="px-3 py-3 text-right">
                                                <div className="font-semibold">{clp(s.total)}</div>
                                                {s.adjustments !== 0 && (
                                                    <div className="text-muted-foreground text-[11px]" title={s.adjustments_note ?? ''}>
                                                        {clp(s.amount)} {s.adjustments > 0 ? '+' : '−'} {clp(Math.abs(s.adjustments))}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-5 py-3 text-right">
                                                {s.status === 'paid' ? (
                                                    <div>
                                                        <EnumBadge tone="success">Pagada</EnumBadge>
                                                        <div className="text-muted-foreground mt-0.5 text-[11px]">
                                                            {s.paid_at} · {s.method}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center justify-end gap-1">
                                                        <ConfirmAction
                                                            size="sm"
                                                            variant="ghost"
                                                            className="text-muted-foreground hover:text-destructive"
                                                            title="¿Eliminar esta liquidación en borrador?"
                                                            description={`${s.coach} · ${s.period}. Podrás generarla de nuevo con los montos actualizados.`}
                                                            href={route('admin.settlements.destroy', s.id)}
                                                            method="delete"
                                                            confirmLabel="Eliminar"
                                                            destructive
                                                        >
                                                            Eliminar
                                                        </ConfirmAction>
                                                        <Button size="sm" onClick={() => setPayOf(s)}>
                                                            <Coins /> Pagar
                                                        </Button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Grupos */}
                <div className="bg-card rounded-2xl border xl:col-span-2">
                    <div className="flex items-center justify-between border-b px-5 py-4">
                        <span className="font-bold">Grupos y escuelas</span>
                        <Button size="sm" variant="ghost" onClick={() => setNewGroup(true)}>
                            <Plus /> Nuevo
                        </Button>
                    </div>
                    {groups.length === 0 ? (
                        <EmptyState
                            icon={Users}
                            title="Sin grupos activos"
                            description="Crea clases grupales semanales; reservan la cancha automáticamente."
                            className="m-5"
                        />
                    ) : (
                        <ul className="divide-y">
                            {groups.map((g) => (
                                <li key={g.id} className="flex gap-3 px-5 py-3">
                                    <div className="bg-court dark:bg-primary flex w-12 shrink-0 flex-col items-center justify-center rounded-xl py-1.5 text-white">
                                        <span className="text-[10px] font-bold uppercase opacity-80">{DAY_NAMES[g.weekday - 1].slice(0, 3)}</span>
                                        <span className="tabular font-display text-sm font-bold">{g.start_time}</span>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <span className="truncate font-semibold">{g.name}</span>
                                            {g.level && <EnumBadge tone="ball">{g.level}</EnumBadge>}
                                        </div>
                                        <div className="text-muted-foreground truncate text-xs">
                                            {g.coach} · {g.court} · {g.duration_minutes} min
                                            {g.price_per_session > 0 && ` · ${clp(g.price_per_session)}/sesión`}
                                        </div>
                                        <div className="mt-1.5 flex items-center gap-2">
                                            <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                                                <div
                                                    className="bg-ball h-full rounded-full"
                                                    style={{ width: `${g.capacity ? Math.min(100, (g.students.length / g.capacity) * 100) : 0}%` }}
                                                />
                                            </div>
                                            <span className="text-muted-foreground text-[11px]" title={g.students.map((s) => s.name).join(', ')}>
                                                {g.students.length}
                                                {g.capacity ? `/${g.capacity}` : ''} alumnos
                                            </span>
                                        </div>
                                        <div className="text-muted-foreground mt-0.5 text-[11px]">
                                            {g.starts_on} → {g.ends_on ?? 'sin término'}
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            {profileOf && <ProfileDialog coach={profileOf} payModes={pay_modes} onClose={() => setProfileOf(null)} />}
            {settleOf && (
                <SettleDialog
                    coaches={coaches}
                    coach={settleOf === 'any' ? null : settleOf}
                    from={period.desde}
                    to={period.hasta}
                    onClose={() => setSettleOf(null)}
                />
            )}
            {payOf && <PayDialog settlement={payOf} methods={methods} onClose={() => setPayOf(null)} />}
            {newGroup && <GroupDialog coaches={coaches} courts={courts} onClose={() => setNewGroup(false)} />}
        </AdminLayout>
    );
}

function ProfileDialog({ coach, payModes, onClose }: { coach: Coach; payModes: Record<string, string>; onClose: () => void }) {
    const p = coach.profile;
    const form = useForm({
        pay_mode: p?.pay_mode ?? 'hourly',
        rate: (p?.rate ?? '') as number | '',
        percentage: (p?.percentage ?? '') as number | '',
        class_price: (p?.class_price ?? '') as number | '',
        bank_details: p?.bank_details ?? '',
        active: p?.active ?? true,
    });
    const mode = MODE_HELP[form.data.pay_mode] ?? { help: '' };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, percentage: d.percentage === '' ? null : d.percentage }));
        form.put(route('admin.coaches.profile', coach.id), { preserveScroll: true, onSuccess: onClose });
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle>Tarifa de {coach.name}</DialogTitle>
                        <DialogDescription>Define cómo se calcula lo que le corresponde por sus clases.</DialogDescription>
                    </DialogHeader>
                    <Field label="Modalidad de pago" error={form.errors.pay_mode}>
                        <div className="grid gap-2">
                            {Object.entries(payModes).map(([v, l]) => {
                                const on = form.data.pay_mode === v;
                                return (
                                    <button
                                        type="button"
                                        key={v}
                                        onClick={() => form.setData('pay_mode', v)}
                                        className={cn(
                                            'flex items-start gap-3 rounded-xl border-2 p-3 text-left transition',
                                            on ? 'border-primary bg-primary/5' : 'hover:border-primary/30',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2',
                                                on ? 'border-primary' : 'border-muted-foreground/40',
                                            )}
                                        >
                                            {on && <span className="bg-primary size-2 rounded-full" />}
                                        </span>
                                        <span>
                                            <span className="block text-sm font-semibold">{l}</span>
                                            <span className="text-muted-foreground block text-xs">{MODE_HELP[v]?.help}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </Field>
                    {mode.rateLabel && (
                        <Field label={mode.rateLabel} error={form.errors.rate}>
                            <MoneyInput value={form.data.rate} onChange={(v) => form.setData('rate', v)} />
                        </Field>
                    )}
                    {mode.usesPercentage && (
                        <Field label="Porcentaje para el profesor" error={form.errors.percentage}>
                            <div className="relative">
                                <Input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={0.5}
                                    value={form.data.percentage}
                                    onChange={(e) => form.setData('percentage', e.target.value === '' ? '' : Number(e.target.value))}
                                    className="pr-8"
                                />
                                <Percent className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2" />
                            </div>
                        </Field>
                    )}
                    <Field
                        label="Precio de la clase para el alumno"
                        hint="Referencia para cobrar las clases en recepción."
                        error={form.errors.class_price}
                    >
                        <MoneyInput value={form.data.class_price} onChange={(v) => form.setData('class_price', v)} />
                    </Field>
                    <Field label="Datos para transferir" error={form.errors.bank_details}>
                        <Textarea
                            rows={3}
                            value={form.data.bank_details}
                            onChange={(e) => form.setData('bank_details', e.target.value)}
                            placeholder="Banco, tipo de cuenta, número, RUT y correo"
                        />
                    </Field>
                    <SwitchRow
                        label="Profesor activo"
                        hint="Si lo desactivas, no aparece al agendar clases."
                        checked={form.data.active}
                        onChange={(v) => form.setData('active', v)}
                    />
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <Save /> Guardar tarifa
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function SettleDialog({
    coaches,
    coach,
    from,
    to,
    onClose,
}: {
    coaches: Coach[];
    coach: Coach | null;
    from: string;
    to: string;
    onClose: () => void;
}) {
    const payable = coaches.filter((c) => c.profile?.pay_mode !== 'court_rent');
    const form = useForm({
        coach_id: String(coach?.id ?? payable[0]?.id ?? ''),
        period_start: from,
        period_end: to,
        adjustments: '' as string,
        adjustments_note: '',
    });
    const selected = coaches.find((c) => String(c.id) === form.data.coach_id);
    const adj = parseInt(form.data.adjustments || '0', 10) || 0;
    const samePeriod = form.data.period_start === from && form.data.period_end === to;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, coach_id: Number(d.coach_id), adjustments: adj }));
        form.post(route('admin.settlements.store'), { preserveScroll: true, onSuccess: onClose });
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Liquidar profesor</DialogTitle>
                        <DialogDescription>
                            Se calcula con las clases dictadas en el periodo; queda como borrador hasta que la pagues.
                        </DialogDescription>
                    </DialogHeader>
                    <Field label="Profesor" error={form.errors.coach_id}>
                        <NativeSelect value={form.data.coach_id} onChange={(e) => form.setData('coach_id', e.target.value)}>
                            {payable.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </NativeSelect>
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Desde" error={form.errors.period_start}>
                            <Input type="date" value={form.data.period_start} onChange={(e) => form.setData('period_start', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={form.errors.period_end}>
                            <Input type="date" value={form.data.period_end} onChange={(e) => form.setData('period_end', e.target.value)} />
                        </Field>
                    </div>
                    <Field label="Ajuste (opcional)" hint="Usa un signo menos para descontar. Ej.: -5000" error={form.errors.adjustments}>
                        <Input
                            inputMode="numeric"
                            value={form.data.adjustments}
                            onChange={(e) => form.setData('adjustments', e.target.value.replace(/[^\d-]/g, ''))}
                            placeholder="0"
                        />
                    </Field>
                    {adj !== 0 && (
                        <Field label="Motivo del ajuste" error={form.errors.adjustments_note}>
                            <Input
                                value={form.data.adjustments_note}
                                onChange={(e) => form.setData('adjustments_note', e.target.value)}
                                placeholder="Bono por torneo, descuento por atraso…"
                            />
                        </Field>
                    )}
                    {selected && samePeriod && (
                        <div className="bg-muted/60 rounded-xl p-3 text-sm">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">
                                    {selected.period.classes} clases · {num(selected.period.hours)} h
                                </span>
                                <span className="tabular">{clp(selected.period.amount)}</span>
                            </div>
                            {adj !== 0 && (
                                <div className="text-muted-foreground flex justify-between">
                                    <span>Ajuste</span>
                                    <span className="tabular">{clp(adj)}</span>
                                </div>
                            )}
                            <div className="mt-1 flex justify-between border-t pt-1 font-bold">
                                <span>Total estimado</span>
                                <span className="tabular">{clp(selected.period.amount + adj)}</span>
                            </div>
                        </div>
                    )}
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.coach_id}>
                            <Receipt /> Generar liquidación
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function PayDialog({ settlement, methods, onClose }: { settlement: Settlement; methods: { value: string; label: string }[]; onClose: () => void }) {
    const form = useForm({ method: methods.find((m) => m.value === 'transfer')?.value ?? methods[0]?.value ?? '' });
    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-sm">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(route('admin.settlements.pay', settlement.id), { preserveScroll: true, onSuccess: onClose });
                    }}
                    className="grid gap-4"
                >
                    <DialogHeader>
                        <DialogTitle>Pagar liquidación</DialogTitle>
                        <DialogDescription>
                            {settlement.coach} · {settlement.period}. Queda registrada como gasto del club.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="bg-muted/60 rounded-xl py-4 text-center">
                        <div className="tabular font-display text-3xl font-bold">{clp(settlement.total)}</div>
                    </div>
                    <Field label="Medio de pago" error={form.errors.method}>
                        <div className="grid grid-cols-2 gap-2">
                            {methods.map((m) => (
                                <button
                                    type="button"
                                    key={m.value}
                                    onClick={() => form.setData('method', m.value)}
                                    className={cn(
                                        'h-10 rounded-lg border-2 text-sm font-medium transition',
                                        form.data.method === m.value ? 'border-primary bg-primary/10 text-primary' : 'hover:border-primary/30',
                                    )}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.method}>
                            <Coins /> Confirmar pago
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function GroupDialog({ coaches, courts, onClose }: { coaches: Coach[]; courts: { id: number; name: string }[]; onClose: () => void }) {
    const [students, setStudents] = useState<FoundPlayer[]>([]);
    const form = useForm({
        name: '',
        level: '',
        coach_id: String(coaches[0]?.id ?? ''),
        court_id: String(courts[0]?.id ?? ''),
        weekday: '1',
        start_time: '19:00',
        duration_minutes: 60,
        starts_on: todayIso(),
        ends_on: addDaysIso(todayIso(), 7 * 12),
        price_per_session: '' as number | '',
        capacity: 4 as number | '',
    });
    const full = form.data.capacity !== '' && students.length >= form.data.capacity;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            coach_id: Number(d.coach_id),
            court_id: Number(d.court_id),
            weekday: Number(d.weekday),
            price_per_session: d.price_per_session === '' ? 0 : d.price_per_session,
            capacity: d.capacity === '' ? null : d.capacity,
            student_ids: students.map((s) => s.id),
        }));
        form.post(route('admin.groups.store'), { preserveScroll: true, onSuccess: onClose });
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Nuevo grupo / escuela</DialogTitle>
                        <DialogDescription>
                            Reserva la cancha todas las semanas entre las fechas indicadas. Las fechas con choque se saltan.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-[1fr_120px] gap-3">
                        <Field label="Nombre" error={form.errors.name}>
                            <Input
                                value={form.data.name}
                                onChange={(e) => form.setData('name', e.target.value)}
                                placeholder="Escuela infantil"
                                autoFocus
                            />
                        </Field>
                        <Field label="Nivel" error={form.errors.level}>
                            <Input value={form.data.level} onChange={(e) => form.setData('level', e.target.value)} placeholder="Inicial" />
                        </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Profesor" error={form.errors.coach_id}>
                            <NativeSelect value={form.data.coach_id} onChange={(e) => form.setData('coach_id', e.target.value)}>
                                {coaches.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Cancha" error={form.errors.court_id}>
                            <NativeSelect value={form.data.court_id} onChange={(e) => form.setData('court_id', e.target.value)}>
                                {courts.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>
                    <Field label="Día de la semana" error={form.errors.weekday}>
                        <div className="grid grid-cols-7 gap-1">
                            {DAY_NAMES.map((d, i) => (
                                <button
                                    type="button"
                                    key={d}
                                    onClick={() => form.setData('weekday', String(i + 1))}
                                    className={cn(
                                        'h-9 rounded-lg border text-xs font-semibold transition',
                                        form.data.weekday === String(i + 1)
                                            ? 'border-primary bg-primary text-primary-foreground'
                                            : 'text-muted-foreground hover:border-primary/40',
                                    )}
                                >
                                    {d.slice(0, 3)}
                                </button>
                            ))}
                        </div>
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Hora" error={form.errors.start_time}>
                            <Input
                                type="time"
                                step={1800}
                                value={form.data.start_time}
                                onChange={(e) => form.setData('start_time', e.target.value)}
                            />
                        </Field>
                        <Field label="Duración" error={form.errors.duration_minutes}>
                            <NativeSelect
                                value={form.data.duration_minutes}
                                onChange={(e) => form.setData('duration_minutes', Number(e.target.value))}
                            >
                                {[60, 90, 120].map((d) => (
                                    <option key={d} value={d}>
                                        {d} minutos
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Primera clase desde" error={form.errors.starts_on}>
                            <Input type="date" value={form.data.starts_on} onChange={(e) => form.setData('starts_on', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={form.errors.ends_on}>
                            <Input
                                type="date"
                                value={form.data.ends_on}
                                min={form.data.starts_on}
                                onChange={(e) => form.setData('ends_on', e.target.value)}
                            />
                        </Field>
                        <Field label="Precio por sesión" error={form.errors.price_per_session}>
                            <MoneyInput value={form.data.price_per_session} onChange={(v) => form.setData('price_per_session', v)} />
                        </Field>
                        <Field label="Cupos" error={form.errors.capacity}>
                            <Input
                                type="number"
                                min={1}
                                max={12}
                                value={form.data.capacity}
                                onChange={(e) => form.setData('capacity', e.target.value === '' ? '' : Number(e.target.value))}
                            />
                        </Field>
                    </div>
                    <Field
                        label={`Alumnos (${students.length}${form.data.capacity ? `/${form.data.capacity}` : ''})`}
                        error={(form.errors as Record<string, string>).student_ids}
                    >
                        {!full && (
                            <PlayerSearch
                                value={null}
                                onChange={(p) => p && setStudents((s) => [...s, p])}
                                exclude={students.map((s) => s.id)}
                                placeholder="Agregar alumno…"
                            />
                        )}
                        {students.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1.5">
                                {students.map((s) => (
                                    <span
                                        key={s.id}
                                        className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full py-1 pr-1.5 pl-3 text-xs font-medium"
                                    >
                                        {s.name}
                                        <button
                                            type="button"
                                            onClick={() => setStudents((list) => list.filter((x) => x.id !== s.id))}
                                            className="hover:bg-primary/20 rounded-full p-0.5"
                                            aria-label={`Quitar a ${s.name}`}
                                        >
                                            <X className="size-3" />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing || !form.data.coach_id || !form.data.court_id}>
                            <Plus /> Crear grupo
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
