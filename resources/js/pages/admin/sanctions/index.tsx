import { Avatar, Segmented, SwitchRow } from '@/components/club-admin/common';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, NativeSelect } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout from '@/layouts/admin-layout';
import { addDaysIso, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Sanction } from '@/types';
import { Link, router, useForm } from '@inertiajs/react';
import { Ban, CalendarClock, FileWarning, Paperclip, ShieldAlert, ShieldCheck, ShieldPlus, Unlock, UserRound } from 'lucide-react';
import { useState } from 'react';

interface Props {
    sanctions: Sanction[];
    filter: string;
    types: Record<string, string>;
    scopes: Record<string, string>;
    reasons: Record<string, string>;
}

const TYPE_INFO: Record<string, { icon: typeof Ban; help: string; tone: string }> = {
    warning: {
        icon: FileWarning,
        help: 'Queda registrada en la ficha del jugador. No le impide reservar ni jugar.',
        tone: 'border-slate-300 bg-slate-50 dark:bg-slate-500/10',
    },
    temporary: {
        icon: CalendarClock,
        help: 'Bloquea al jugador durante un periodo. Se levanta sola al terminar.',
        tone: 'border-amber-400 bg-amber-50 dark:bg-amber-500/10',
    },
    indefinite: {
        icon: Ban,
        help: 'Bloquea al jugador hasta que alguien la levante manualmente.',
        tone: 'border-rose-400 bg-rose-50 dark:bg-rose-500/10',
    },
};

const STATUS_TONE: Record<string, string> = {
    Vigente: 'danger',
    Programada: 'warning',
    Registrada: 'gray',
    Cumplida: 'success',
    Levantada: 'info',
    Sugerida: 'warning',
};

export default function SanctionsIndex({ sanctions, filter, types, scopes, reasons }: Props) {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const preUser = params?.get('user');
    const preName = params?.get('nombre');
    const [creating, setCreating] = useState<boolean>(!!preUser);
    const preset: FoundPlayer | null = preUser
        ? { id: Number(preUser), name: preName ?? 'Jugador seleccionado', short: preName ?? '', phone: null, email: null }
        : null;

    const active = sanctions.filter((s) => s.active).length;

    return (
        <AdminLayout title="Sanciones">
            <PageHeader
                eyebrow="Gestión"
                title="Sanciones"
                description="Amonestaciones y suspensiones por conducta. El jugador recibe un aviso al aplicarlas."
                actions={
                    <Button onClick={() => setCreating(true)}>
                        <ShieldPlus /> Aplicar sanción
                    </Button>
                }
            />

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <Segmented
                    value={filter === 'todas' ? 'todas' : 'vigentes'}
                    onChange={(v) =>
                        router.get(route('admin.sanctions.index'), v === 'todas' ? { estado: 'todas' } : {}, {
                            preserveScroll: true,
                            preserveState: true,
                            replace: true,
                        })
                    }
                    options={[
                        { value: 'vigentes', label: 'Vigentes' },
                        { value: 'todas', label: 'Todas' },
                    ]}
                />
                {filter !== 'todas' && active > 0 && (
                    <span className="text-muted-foreground text-sm">
                        <strong className="text-foreground">{active}</strong> {active === 1 ? 'jugador bloqueado' : 'jugadores bloqueados'} ahora
                    </span>
                )}
            </div>

            {sanctions.length === 0 ? (
                <EmptyState
                    icon={ShieldCheck}
                    title={filter === 'todas' ? 'No hay sanciones registradas' : 'No hay sanciones vigentes'}
                    description="Todo en orden en la cancha."
                    className="mt-4"
                />
            ) : (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    {sanctions.map((s) => (
                        <SanctionCard key={s.id} s={s} />
                    ))}
                </div>
            )}

            {creating && <SanctionDialog preset={preset} types={types} scopes={scopes} reasons={reasons} onClose={() => setCreating(false)} />}
        </AdminLayout>
    );
}

function SanctionCard({ s }: { s: Sanction }) {
    const liftable = !s.lifted_at && s.status !== 'Cumplida';
    return (
        <div className={cn('bg-card relative overflow-hidden rounded-2xl border p-5 shadow-xs', !s.active && !liftable && 'opacity-75')}>
            <span
                className={cn(
                    'absolute inset-y-0 left-0 w-1',
                    s.active ? (s.type.value === 'indefinite' ? 'bg-rose-500' : 'bg-amber-500') : 'bg-muted',
                )}
            />
            <div className="flex items-start gap-3">
                <Avatar id={s.user.id} name={s.user.name} />
                <div className="min-w-0 flex-1">
                    <Link href={route('admin.members.show', s.user.id)} className="truncate font-semibold hover:underline">
                        {s.user.name}
                    </Link>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                        <EnumBadge value={s.type} />
                        <EnumBadge value={s.scope} />
                        <EnumBadge value={s.reason} />
                    </div>
                </div>
                <EnumBadge tone={STATUS_TONE[s.status] ?? 'gray'}>{s.status}</EnumBadge>
            </div>
            <p className="mt-3 text-sm whitespace-pre-line">{s.description}</p>
            <div className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className="flex items-center gap-1">
                    <CalendarClock className="size-3.5" />
                    {s.type.value === 'warning' ? s.starts_at : `${s.starts_at} → ${s.ends_at ?? 'hasta nuevo aviso'}`}
                </span>
                {s.applied_by && (
                    <span className="flex items-center gap-1">
                        <UserRound className="size-3.5" /> Aplicada por {s.applied_by}
                    </span>
                )}
            </div>
            {s.lifted_at && (
                <div className="mt-3 rounded-lg bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-200">
                    Levantada el {s.lifted_at}
                    {s.lifted_by && ` por ${s.lifted_by}`}
                    {s.lift_reason && `: ${s.lift_reason}`}
                </div>
            )}
            {liftable && s.type.value !== 'warning' && (
                <div className="mt-4 flex justify-end border-t pt-3">
                    <ConfirmAction
                        size="sm"
                        variant="outline"
                        title={`¿Levantar la sanción de ${s.user.name}?`}
                        description="El jugador podrá volver a reservar e inscribirse de inmediato. Queda registrado quién la levantó y por qué."
                        href={route('admin.sanctions.lift', s.id)}
                        reasonLabel="Motivo (obligatorio)"
                        reasonRequired
                        confirmLabel="Levantar sanción"
                    >
                        <Unlock /> Levantar
                    </ConfirmAction>
                </div>
            )}
        </div>
    );
}

function SanctionDialog({
    preset,
    types,
    scopes,
    reasons,
    onClose,
}: {
    preset: FoundPlayer | null;
    types: Record<string, string>;
    scopes: Record<string, string>;
    reasons: Record<string, string>;
    onClose: () => void;
}) {
    const [player, setPlayer] = useState<FoundPlayer | null>(preset);
    const [endMode, setEndMode] = useState<'days' | 'date'>('days');
    const form = useForm({
        user_id: preset?.id ?? ('' as number | ''),
        type: 'warning',
        scope: 'all',
        reason: 'unsporting',
        description: '',
        starts_at: todayIso(),
        days: 7 as number | '',
        ends_at: addDaysIso(todayIso(), 7),
        cancel_bookings: true as boolean,
        evidence: null as File | null,
    });
    const temporary = form.data.type === 'temporary';
    const blocking = form.data.type !== 'warning';

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            user_id: player?.id ?? '',
            days: temporary && endMode === 'days' ? d.days : '',
            ends_at: temporary && endMode === 'date' ? d.ends_at : '',
            cancel_bookings: blocking && d.cancel_bookings,
        }));
        form.post(route('admin.sanctions.store'), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                onClose();
                if (preset) router.get(route('admin.sanctions.index'), {}, { replace: true, preserveScroll: true });
            },
        });
    };

    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <ShieldAlert className="size-5 text-rose-600" /> Aplicar sanción
                        </DialogTitle>
                        <DialogDescription>Describe los hechos con claridad: el jugador recibe esta información.</DialogDescription>
                    </DialogHeader>

                    <Field label="Jugador" error={form.errors.user_id}>
                        <PlayerSearch value={player} onChange={setPlayer} />
                    </Field>

                    <Field label="Tipo de sanción" error={form.errors.type}>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {Object.entries(types).map(([v, l]) => {
                                const info = TYPE_INFO[v];
                                const on = form.data.type === v;
                                const Icon = info?.icon ?? ShieldAlert;
                                return (
                                    <button
                                        type="button"
                                        key={v}
                                        onClick={() => form.setData('type', v)}
                                        className={cn(
                                            'rounded-xl border-2 p-3 text-left transition',
                                            on ? info?.tone : 'border-border hover:border-muted-foreground/40',
                                        )}
                                    >
                                        <Icon className={cn('size-5', on ? 'text-foreground' : 'text-muted-foreground')} />
                                        <div className="mt-2 text-sm font-semibold">{l}</div>
                                        <div className="text-muted-foreground mt-0.5 text-[11px] leading-snug">{info?.help}</div>
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Alcance" error={form.errors.scope} hint={blocking ? 'Qué no podrá hacer mientras dure.' : undefined}>
                            <NativeSelect value={form.data.scope} onChange={(e) => form.setData('scope', e.target.value)}>
                                {Object.entries(scopes).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label="Motivo" error={form.errors.reason}>
                            <NativeSelect value={form.data.reason} onChange={(e) => form.setData('reason', e.target.value)}>
                                {Object.entries(reasons).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>

                    <Field label="Qué pasó" error={form.errors.description}>
                        <Textarea
                            rows={4}
                            required
                            value={form.data.description}
                            onChange={(e) => form.setData('description', e.target.value)}
                            placeholder="Fecha, cancha, testigos y lo ocurrido."
                        />
                    </Field>

                    <div className={cn('grid gap-3', temporary && 'sm:grid-cols-2')}>
                        <Field label="Desde" error={form.errors.starts_at}>
                            <Input type="date" value={form.data.starts_at} onChange={(e) => form.setData('starts_at', e.target.value)} />
                        </Field>
                        {temporary && (
                            <Field
                                label={
                                    <span className="flex items-center justify-between gap-2">
                                        Duración
                                        <span className="flex gap-2 text-xs font-normal">
                                            <button
                                                type="button"
                                                onClick={() => setEndMode('days')}
                                                className={endMode === 'days' ? 'text-primary font-semibold' : 'text-muted-foreground'}
                                            >
                                                Días
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setEndMode('date')}
                                                className={endMode === 'date' ? 'text-primary font-semibold' : 'text-muted-foreground'}
                                            >
                                                Fecha
                                            </button>
                                        </span>
                                    </span>
                                }
                                error={form.errors.days ?? form.errors.ends_at}
                            >
                                {endMode === 'days' ? (
                                    <div className="relative">
                                        <Input
                                            type="number"
                                            min={1}
                                            value={form.data.days}
                                            onChange={(e) => form.setData('days', e.target.value === '' ? '' : Number(e.target.value))}
                                            className="pr-12"
                                        />
                                        <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-sm">días</span>
                                    </div>
                                ) : (
                                    <Input
                                        type="date"
                                        value={form.data.ends_at}
                                        min={form.data.starts_at}
                                        onChange={(e) => form.setData('ends_at', e.target.value)}
                                    />
                                )}
                            </Field>
                        )}
                    </div>
                    {temporary && endMode === 'days' && form.data.days !== '' && form.data.starts_at && (
                        <p className="text-muted-foreground -mt-3 text-xs">
                            Termina el{' '}
                            {new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(
                                new Date(addDaysIso(form.data.starts_at, Number(form.data.days)) + 'T12:00:00'),
                            )}
                            .
                        </p>
                    )}

                    {blocking && (
                        <SwitchRow
                            label="Cancelar sus reservas e inscripciones futuras"
                            hint="Se anulan sin cargo las que caen dentro de la sanción."
                            checked={form.data.cancel_bookings}
                            onChange={(v) => form.setData('cancel_bookings', v)}
                        />
                    )}

                    <Field
                        label="Evidencia (opcional)"
                        hint="Foto, captura o documento de hasta 5 MB. Solo la ve el personal."
                        error={form.errors.evidence}
                    >
                        <label className="hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-3 py-3 text-sm">
                            <Paperclip className="text-muted-foreground size-4" />
                            <span className={cn('truncate', !form.data.evidence && 'text-muted-foreground')}>
                                {form.data.evidence?.name ?? 'Adjuntar archivo'}
                            </span>
                            <input type="file" className="hidden" onChange={(e) => form.setData('evidence', e.target.files?.[0] ?? null)} />
                        </label>
                    </Field>

                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            variant={blocking ? 'destructive' : 'default'}
                            disabled={form.processing || !player || form.data.description.trim() === ''}
                        >
                            <ShieldPlus /> {blocking ? 'Aplicar suspensión' : 'Registrar amonestación'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
