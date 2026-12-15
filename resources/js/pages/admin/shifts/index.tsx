import { Avatar } from '@/components/club-admin/common';
import { NewMemberDialog } from '@/components/club-admin/new-member-dialog';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { Field } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import AdminLayout from '@/layouts/admin-layout';
import { addDaysIso, dateLabel, toMinutes, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SharedData } from '@/types';
import { Link, router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    CopyPlus,
    Loader2,
    Moon,
    Plus,
    Trash2,
    UserPlus,
    UserX,
} from 'lucide-react';
import { useEffect, useState } from 'react';

type ShiftUser = { id: number; name: string; attended: boolean };
type Shift = {
    id: number;
    date: string;
    starts_at: string;
    ends_at: string;
    label: string | null;
    notes: string | null;
    hours: number;
    users: ShiftUser[];
};
type Coverage = { open: [string, string] | null; gaps: { start: string; end: string; people: number }[]; covered: boolean; required: number };
type Day = { date: string; label: string; is_today: boolean; coverage: Coverage; shifts: Shift[] };

interface Props {
    week: string;
    week_label: string;
    days: Day[];
    staff: { id: number; name: string }[];
    can_manage: boolean;
    can_report: boolean;
    me: number;
    /** Alta de personal desde aquí: null si no tiene permiso para crear personas con perfil. */
    add_staff: { roles: Record<string, string>; assignable: string[] } | null;
}

/** Atajos según el horario de atención del día (mañana hasta las 15:00, tarde desde las 15:00). */
function presetsFor(open: [string, string] | null) {
    const [start, end] = open ?? ['08:00', '23:00'];
    const mid = toMinutes(start) < 15 * 60 && 15 * 60 < endMinutes(start, end) ? '15:00' : null;
    return [
        ...(mid
            ? [
                  { label: 'Mañana', start, end: mid },
                  { label: 'Tarde', start: mid, end },
              ]
            : []),
        { label: 'Completo', start, end },
    ];
}

/** Minutos del término contando desde la medianoche del inicio: si es igual o anterior al inicio, es del día siguiente. */
const endMinutes = (start: string, end: string) => (toMinutes(end) <= toMinutes(start) ? toMinutes(end) + 24 * 60 : toMinutes(end));

export default function Shifts({ week, week_label, days, staff, can_manage, can_report, me, add_staff }: Props) {
    const [addingStaff, setAddingStaff] = useState(false);
    const [editing, setEditing] = useState<{ date: string; open: [string, string] | null; shift: Shift | null } | null>(null);
    const go = (semana: string) => router.get(route('admin.shifts.index'), { semana }, { preserveState: true, preserveScroll: true, replace: true });
    const openDays = days.filter((d) => d.coverage.open);
    const covered = openDays.filter((d) => d.coverage.covered).length;
    const required = days[0]?.coverage.required ?? 1;

    return (
        <AdminLayout title="Turnos del personal" wide>
            <PageHeader
                eyebrow="Personal"
                title="Turnos del personal"
                description={week_label}
                actions={
                    <>
                        <div className="bg-card flex items-center rounded-lg border">
                            <Button variant="ghost" size="icon" onClick={() => go(addDaysIso(week, -7))} aria-label="Semana anterior">
                                <ChevronLeft />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => go(todayIso())}>
                                Esta semana
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => go(addDaysIso(week, 7))} aria-label="Semana siguiente">
                                <ChevronRight />
                            </Button>
                        </div>
                        {can_manage && (
                            <ConfirmAction
                                variant="outline"
                                title="Copiar la semana anterior"
                                description="Se copian los turnos de la semana anterior, con las mismas personas, en los días de esta semana que aún no tienen turnos."
                                href={route('admin.shifts.copy')}
                                data={{ week }}
                                confirmLabel="Copiar"
                            >
                                <CopyPlus /> Copiar semana anterior
                            </ConfirmAction>
                        )}
                        {add_staff && (
                            <Button variant="outline" onClick={() => setAddingStaff(true)}>
                                <UserPlus /> Agregar personal
                            </Button>
                        )}
                        {can_report && (
                            <Button asChild variant="outline">
                                <Link href={route('admin.shifts.report')}>
                                    <ClipboardList /> Días trabajados
                                </Link>
                            </Button>
                        )}
                    </>
                }
            />

            <div
                className={cn(
                    'mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border px-4 py-3 text-sm',
                    covered === openDays.length
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                        : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100',
                )}
            >
                {covered === openDays.length ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
                <span className="font-semibold">
                    {covered} de {openDays.length} días abiertos con el horario cubierto
                </span>
                <span className="opacity-80">
                    Se exige {required} {required === 1 ? 'persona' : 'personas'} a la vez en todo el horario de atención (se cambia en Datos del
                    club).
                </span>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-7">
                {days.map((d) => (
                    <DayColumn
                        key={d.date}
                        day={d}
                        me={me}
                        canManage={can_manage}
                        onAdd={() => setEditing({ date: d.date, open: d.coverage.open, shift: null })}
                        onEdit={(s) => setEditing({ date: d.date, open: d.coverage.open, shift: s })}
                    />
                ))}
            </div>

            {staff.length === 0 && can_manage && (
                <EmptyState
                    className="mt-6"
                    icon={UserX}
                    title="No hay personal registrado"
                    description="Agrega a tu equipo (recepción, encargados) para poder darles turnos. A quien ya es jugador del club le asignas un perfil desde Jugadores."
                    action={
                        add_staff ? (
                            <Button onClick={() => setAddingStaff(true)}>
                                <UserPlus /> Agregar personal
                            </Button>
                        ) : (
                            <Button asChild>
                                <Link href={route('admin.members.index')}>Ir a Jugadores</Link>
                            </Button>
                        )
                    }
                />
            )}

            {can_manage && <ShiftDialog state={editing} staff={staff} onClose={() => setEditing(null)} />}
            {add_staff && (
                <NewMemberDialog
                    staff
                    open={addingStaff}
                    onOpenChange={setAddingStaff}
                    roles={add_staff.roles}
                    canManageRoles
                    assignable={add_staff.assignable}
                />
            )}
        </AdminLayout>
    );
}

function DayColumn({
    day,
    me,
    canManage,
    onAdd,
    onEdit,
}: {
    day: Day;
    me: number;
    canManage: boolean;
    onAdd: () => void;
    onEdit: (s: Shift) => void;
}) {
    const { coverage } = day;
    const open = coverage.open;
    const base = open ? toMinutes(open[0]) : 0;
    // Minutos desde la apertura (los horarios pasada la medianoche siguen contando).
    const offset = (hhmm: string, isEnd = false) => {
        const m = (toMinutes(hhmm) - base + 1440) % 1440;
        return isEnd && m === 0 ? 1440 : m;
    };
    const span = open ? offset(open[1], true) : 1;
    const pos = (hhmm: string, isEnd = false) => (open ? (offset(hhmm, isEnd) / span) * 100 : 0);

    return (
        <div className={cn('bg-card flex flex-col rounded-2xl border', day.is_today && 'ring-primary/40 ring-2')}>
            <div className="border-b px-3.5 pt-3 pb-2.5">
                <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{day.label}</span>
                    {day.is_today && <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[11px] font-semibold">Hoy</span>}
                </div>
                {open ? (
                    <>
                        <div className="text-muted-foreground mt-0.5 text-xs">
                            Abierto {open[0]}–{open[1]}
                        </div>
                        {/* Barra de cobertura: verde cubierto, rojo sin cubrir */}
                        <div
                            className="relative mt-2 h-2 overflow-hidden rounded-full bg-emerald-500/80"
                            title={coverage.covered ? 'Horario cubierto' : 'Hay tramos sin cubrir'}
                        >
                            {coverage.gaps.map((g) => (
                                <div
                                    key={g.start}
                                    className="absolute inset-y-0 bg-rose-500"
                                    style={{ left: `${pos(g.start)}%`, width: `${pos(g.end, true) - pos(g.start)}%` }}
                                />
                            ))}
                        </div>
                        {coverage.covered ? (
                            <div className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                                <CheckCircle2 className="size-3" /> Cubierto
                            </div>
                        ) : (
                            <ul className="mt-1.5 space-y-0.5 text-[11px] font-semibold text-rose-600">
                                {coverage.gaps.map((g) => (
                                    <li key={g.start}>
                                        Falta {g.start}–{g.end}
                                        {g.people > 0 && ` (hay ${g.people} de ${coverage.required})`}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                ) : (
                    <div className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
                        <Moon className="size-3" /> Cerrado
                    </div>
                )}
            </div>

            <div className="flex flex-1 flex-col gap-2 p-2.5">
                {day.shifts.map((s) => {
                    const mine = s.users.some((u) => u.id === me);
                    return (
                        <div
                            key={s.id}
                            role={canManage ? 'button' : undefined}
                            tabIndex={canManage ? 0 : undefined}
                            onClick={() => canManage && onEdit(s)}
                            onKeyDown={(e) => canManage && e.key === 'Enter' && onEdit(s)}
                            className={cn(
                                'bg-background rounded-xl border p-2.5 text-left',
                                canManage && 'hover:border-primary/40 cursor-pointer',
                                mine && 'border-primary/50 bg-primary/5',
                            )}
                        >
                            <div className="flex items-baseline justify-between gap-2">
                                <span className="tabular text-sm font-bold">
                                    {s.starts_at}–{s.ends_at}
                                </span>
                                <span className="text-muted-foreground text-[11px]">{s.label ?? `${s.hours} h`}</span>
                            </div>
                            <ul className="mt-1.5 space-y-1">
                                {s.users.map((u) => (
                                    <li
                                        key={u.id}
                                        className={cn('flex items-center gap-1.5 text-xs', !u.attended && 'text-muted-foreground line-through')}
                                    >
                                        <Avatar id={u.id} name={u.name} className="size-5 text-[9px]" />
                                        <span className="truncate">{u.id === me ? 'Tú' : u.name}</span>
                                        {!u.attended && <span className="ml-auto text-[10px] font-semibold text-rose-600 no-underline">faltó</span>}
                                    </li>
                                ))}
                            </ul>
                            {s.notes && <p className="text-muted-foreground mt-1.5 line-clamp-2 text-[11px]">{s.notes}</p>}
                        </div>
                    );
                })}
                {day.shifts.length === 0 && open && <p className="text-muted-foreground px-1 py-2 text-center text-xs">Sin turnos</p>}
                {canManage && (
                    <Button variant="ghost" size="sm" className="text-muted-foreground mt-auto w-full border border-dashed" onClick={onAdd}>
                        <Plus /> Agregar turno
                    </Button>
                )}
            </div>
        </div>
    );
}

function ShiftDialog({
    state,
    staff,
    onClose,
}: {
    state: { date: string; open: [string, string] | null; shift: Shift | null } | null;
    staff: { id: number; name: string }[];
    onClose: () => void;
}) {
    const shift = state?.shift ?? null;
    const presets = presetsFor(state?.open ?? null);
    const form = useForm({ date: '', starts_at: '08:00', ends_at: '15:00', label: '', notes: '', user_ids: [] as number[] });

    useEffect(() => {
        if (!state) return;
        form.clearErrors();
        form.setData(
            shift
                ? {
                      date: shift.date,
                      starts_at: shift.starts_at,
                      ends_at: shift.ends_at,
                      label: shift.label ?? '',
                      notes: shift.notes ?? '',
                      user_ids: shift.users.map((u) => u.id),
                  }
                : { date: state.date, starts_at: presets[0].start, ends_at: presets[0].end, label: presets[0].label, notes: '', user_ids: [] },
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state]);

    const close = (page: { props: unknown }) => {
        if (!(page.props as SharedData).flash?.error) onClose();
    };
    const toggle = (id: number) =>
        form.setData('user_ids', form.data.user_ids.includes(id) ? form.data.user_ids.filter((x) => x !== id) : [...form.data.user_ids, id]);

    return (
        <Dialog open={!!state} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.transform((d) => ({ ...d, label: d.label || null, notes: d.notes || null }));
                        const opts = { preserveScroll: true, preserveState: true, onSuccess: close };
                        if (shift) form.put(route('admin.shifts.update', shift.id), opts);
                        else form.post(route('admin.shifts.store'), opts);
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>{shift ? 'Editar turno' : 'Nuevo turno'}</DialogTitle>
                        <DialogDescription>
                            {form.data.date && dateLabel(form.data.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-wrap gap-1.5">
                        {presets.map((p) => (
                            <button
                                key={p.label}
                                type="button"
                                onClick={() => form.setData((d) => ({ ...d, starts_at: p.start, ends_at: p.end, label: p.label }))}
                                className={cn(
                                    'rounded-full border px-3 py-1 text-xs font-medium transition',
                                    form.data.starts_at === p.start && form.data.ends_at === p.end
                                        ? 'border-primary bg-primary/10 text-primary'
                                        : 'hover:bg-accent',
                                )}
                            >
                                {p.label} · {p.start}–{p.end}
                            </button>
                        ))}
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        <Field label="Fecha" error={form.errors.date} className="col-span-3 sm:col-span-1">
                            <Input type="date" value={form.data.date} onChange={(e) => form.setData('date', e.target.value)} />
                        </Field>
                        <Field label="Desde" error={form.errors.starts_at}>
                            <Input type="time" step={900} value={form.data.starts_at} onChange={(e) => form.setData('starts_at', e.target.value)} />
                        </Field>
                        <Field label="Hasta" error={form.errors.ends_at}>
                            <Input type="time" step={900} value={form.data.ends_at} onChange={(e) => form.setData('ends_at', e.target.value)} />
                        </Field>
                    </div>
                    <Field label={`Personas en el turno (${form.data.user_ids.length})`} error={form.errors.user_ids}>
                        <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
                            {staff.map((p) => (
                                <label key={p.id} className="hover:bg-muted/50 flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                                    <Checkbox checked={form.data.user_ids.includes(p.id)} onCheckedChange={() => toggle(p.id)} />
                                    <Avatar id={p.id} name={p.name} className="size-6 text-[10px]" />
                                    <span className="flex-1">{p.name}</span>
                                    {shift && form.data.user_ids.includes(p.id) && <AttendanceToggle shift={shift} userId={p.id} />}
                                </label>
                            ))}
                        </div>
                    </Field>
                    <Field label="Nota (opcional)" error={form.errors.notes}>
                        <Input
                            value={form.data.notes}
                            onChange={(e) => form.setData('notes', e.target.value)}
                            placeholder="Ej.: abre y cuadra la caja"
                        />
                    </Field>
                    <DialogFooter className="gap-2 sm:justify-between">
                        {shift ? (
                            <ConfirmAction
                                type="button"
                                variant="ghost"
                                className="text-rose-600"
                                title="Eliminar turno"
                                description={`${shift.starts_at}–${shift.ends_at} del ${dateLabel(shift.date, { day: 'numeric', month: 'long' })}.`}
                                href={route('admin.shifts.destroy', shift.id)}
                                method="delete"
                                confirmLabel="Eliminar"
                                destructive
                            >
                                <Trash2 /> Eliminar
                            </ConfirmAction>
                        ) : (
                            <span />
                        )}
                        <Button type="submit" disabled={form.processing || form.data.user_ids.length === 0}>
                            {form.processing && <Loader2 className="animate-spin" />}
                            {shift ? 'Guardar cambios' : 'Crear turno'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Marca si la persona asistió o faltó (solo turnos guardados). */
function AttendanceToggle({ shift, userId }: { shift: Shift; userId: number }) {
    const attended = shift.users.find((u) => u.id === userId)?.attended ?? true;
    return (
        <button
            type="button"
            onClick={(e) => {
                e.preventDefault();
                router.post(
                    route('admin.shifts.attendance', shift.id),
                    { user_id: userId, attended: !attended },
                    { preserveScroll: true, preserveState: false },
                );
            }}
            className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                attended ? 'bg-emerald-500/10 text-emerald-700 hover:bg-rose-500/10 hover:text-rose-700' : 'bg-rose-500/10 text-rose-700',
            )}
            title={attended ? 'Marcar que faltó' : 'Marcar que asistió'}
        >
            {attended ? 'Asistió' : 'Faltó'}
        </button>
    );
}
