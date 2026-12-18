import { Avatar } from '@/components/club-admin/common';
import { GENDERS, MemberFields, type MemberFormData, SIDES } from '@/components/club-admin/member-form';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput } from '@/components/padel/field';
import { SectionTitle } from '@/components/padel/page-header';
import { StatCard } from '@/components/padel/stat-card';
import { MethodPicker } from '@/components/reservations/method-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import AdminLayout, { useCan } from '@/layouts/admin-layout';
import { clp, dateLabel, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Registration, Reservation, Sale, Sanction, UserBrief } from '@/types';
import { Link, router, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarDays,
    CalendarX,
    Clock,
    ExternalLink,
    Lock,
    LockOpen,
    Mail,
    Medal,
    MessageCircle,
    Phone,
    Save,
    Send,
    ShieldAlert,
    ShieldPlus,
    ShoppingBag,
    Star,
    Trash2,
    TrendingUp,
    Trophy,
    Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';

interface Member extends UserBrief {
    roles: string[];
    category: string | null;
    side: string | null;
    is_member: boolean;
    active: boolean;
    sanctioned: boolean;
    since: string | null;
    rut: string | null;
    gender: string | null;
    birthdate: string | null;
    notes: string | null;
    member_until: string | null;
    invited_at: string | null;
    whatsapp: string | null;
    contact_lock: string | null;
    email_locked: boolean;
    can_invite: boolean;
    photo: string | null;
    /** Niveles en que quedó bloqueado por títulos (regla del club «titles_to_promote»). */
    locks: { level: number; label: string; titles: number; promote_to: string | null }[];
    titles: { level: string; titles: number }[];
    unlocked_levels: string[];
    profile_url: string;
    /** Por qué no se puede eliminar (null = se puede). */
    remove_block?: string | null;
}

interface Props {
    member: Member;
    stats: {
        reservations: number;
        no_shows: number;
        late_cancellations: number;
        spent: number;
        consumption: number;
        balance: number;
        ranking_points: number;
    };
    sales: Sale[];
    methods: Option[];
    reservations: Reservation[];
    registrations: (Registration & { tournament: string; category: string })[];
    sanctions: Sanction[];
    roles: Record<string, string>;
    can_manage_roles: boolean;
    assignable: string[];
    can_edit: boolean;
}

export default function MemberShow({
    member,
    stats,
    reservations,
    registrations,
    sales,
    methods,
    sanctions,
    roles,
    can_manage_roles,
    assignable,
    can_edit,
}: Props) {
    const [inviting, setInviting] = useState(false);
    const [paying, setPaying] = useState<Sale | null>(null);
    const can = useCan();
    const canSanction = can('sanctions.manage');
    const form = useForm<MemberFormData & { active: boolean }>({
        name: member.name,
        email: member.email ?? '',
        phone: member.phone ?? '',
        rut: member.rut ?? '',
        gender: member.gender ?? '',
        birthdate: member.birthdate ?? '',
        roles: member.roles.length ? member.roles : ['jugador'],
        category: member.category ?? '',
        side: member.side ?? '',
        is_member: member.is_member,
        member_until: member.member_until ?? '',
        notes: member.notes ?? '',
        active: member.active,
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => {
            const out: Record<string, unknown> = { ...d, member_until: d.is_member ? d.member_until : '' };
            return out;
        });
        form.put(route('admin.members.update', member.id), { preserveScroll: true });
    };

    const activeSanction = sanctions.find((s) => s.active);

    return (
        <AdminLayout title={member.name}>
            <Link
                href={route('admin.members.index')}
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
            >
                <ArrowLeft className="size-4" /> Jugadores
            </Link>

            {/* Cabecera del perfil */}
            <div className="bg-court relative mt-3 overflow-hidden rounded-3xl p-5 text-white sm:p-7">
                <div className="bg-ball/20 pointer-events-none absolute -top-16 -right-16 size-56 rounded-full blur-2xl" />
                <div className="pointer-events-none absolute right-6 bottom-0 hidden h-full w-40 border-x-2 border-white/10 sm:block" />
                <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
                    {member.photo ? (
                        <img src={member.photo} alt={member.name} className="size-16 shrink-0 rounded-full object-cover ring-4 ring-white/15" />
                    ) : (
                        <Avatar id={member.id} name={member.name} className="size-16 text-xl ring-4 ring-white/15" />
                    )}
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="font-display truncate text-2xl font-bold sm:text-3xl">{member.name}</h1>
                            {member.is_member && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-amber-950">
                                    <Star className="size-3 fill-current" /> Socio
                                </span>
                            )}
                            {member.category && (
                                <span className="bg-ball font-display text-ball-foreground rounded-full px-2 py-0.5 text-xs font-bold">
                                    {member.category}
                                </span>
                            )}
                            {!member.active && <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold">Inactivo</span>}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/75">
                            {member.phone && (
                                <a href={`tel:${member.phone}`} className="flex items-center gap-1.5 hover:text-white">
                                    <Phone className="size-3.5" /> {member.phone}
                                </a>
                            )}
                            {member.email && (
                                <a href={`mailto:${member.email}`} className="flex items-center gap-1.5 hover:text-white">
                                    <Mail className="size-3.5" /> {member.email}
                                </a>
                            )}
                            {member.side && (
                                <span>{member.side === 'both' ? 'Juega de drive y revés' : `Juega de ${SIDES[member.side]?.toLowerCase()}`}</span>
                            )}
                            {member.gender && <span>{GENDERS[member.gender]}</span>}
                            {member.since && <span>En el club desde {member.since}</span>}
                            <a href={member.profile_url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 hover:text-white">
                                <ExternalLink className="size-3.5" /> Perfil público
                            </a>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                            {member.roles.map((r) => (
                                <span key={r} className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/20">
                                    {(roles[r] ?? r).split(' / ')[0]}
                                </span>
                            ))}
                        </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-stretch">
                        {member.whatsapp && (
                            <Button asChild variant="secondary">
                                <a href={member.whatsapp} target="_blank" rel="noreferrer" title="Abre WhatsApp con un mensaje listo para enviar">
                                    <MessageCircle /> Enviar por WhatsApp
                                </a>
                            </Button>
                        )}
                        {can_edit && member.can_invite && (
                            <Button
                                variant="secondary"
                                disabled={inviting}
                                title={member.invited_at ? `Última invitación: ${member.invited_at}` : 'Envía un correo para que cree su clave'}
                                onClick={() =>
                                    router.post(
                                        route('admin.members.invite', member.id),
                                        {},
                                        { preserveScroll: true, onStart: () => setInviting(true), onFinish: () => setInviting(false) },
                                    )
                                }
                            >
                                <Send /> {member.invited_at ? 'Reenviar invitación' : 'Invitar a crear clave'}
                            </Button>
                        )}
                        {canSanction && (
                            <Button asChild variant="secondary">
                                <Link href={route('admin.sanctions.index', { user: member.id, nombre: member.name })}>
                                    <ShieldPlus /> Aplicar sanción
                                </Link>
                            </Button>
                        )}
                        {can_edit && member.remove_block === null && (
                            <ConfirmAction
                                variant="secondary"
                                method="delete"
                                destructive
                                href={route('admin.members.destroy', member.id)}
                                title={`¿Eliminar a ${member.name}?`}
                                description="Deja de aparecer en los jugadores del club. Sus reservas y pagos se conservan a su nombre, como invitado."
                                confirmLabel="Eliminar jugador"
                            >
                                <Trash2 /> Eliminar jugador
                            </ConfirmAction>
                        )}
                    </div>
                </div>
            </div>

            {member.locks.map((l) => (
                <div
                    key={l.level}
                    className="mt-4 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                >
                    <Lock className="size-5 shrink-0" />
                    <div className="min-w-0 flex-1">
                        <div className="font-semibold">
                            Bloqueado en {l.label}: {l.titles} {l.titles === 1 ? 'título' : 'títulos'}
                        </div>
                        <div className="opacity-80">
                            Ya ganó lo suficiente en {l.label}: para jugarla necesita una pareja de menor categoría. Súbelo de categoría o
                            desbloquéalo si debe seguir ahí.
                        </div>
                    </div>
                    {can_edit && (
                        <div className="flex shrink-0 flex-wrap gap-2">
                            {l.promote_to && (
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        router.post(route('admin.members.promote', member.id), { level: l.level }, { preserveScroll: true })
                                    }
                                >
                                    <TrendingUp /> Subir a {l.promote_to}
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => router.post(route('admin.members.unlock', member.id), { level: l.level }, { preserveScroll: true })}
                            >
                                <LockOpen /> Desbloquear
                            </Button>
                        </div>
                    )}
                </div>
            ))}
            {(member.titles.length > 0 || member.unlocked_levels.length > 0) && (
                <div className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {member.titles.length > 0 && <span>Títulos: {member.titles.map((t) => `${t.titles} en ${t.level}`).join(', ')}</span>}
                    {member.unlocked_levels.length > 0 && <span>Desbloqueado en {member.unlocked_levels.join(', ')}</span>}
                </div>
            )}

            {activeSanction && (
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                    <ShieldAlert className="mt-0.5 size-5 shrink-0" />
                    <div>
                        <div className="font-semibold">{activeSanction.summary}</div>
                        <div className="opacity-80">{activeSanction.description}</div>
                    </div>
                </div>
            )}

            <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="Reservas" value={num(stats.reservations)} icon={CalendarDays} />
                <StatCard label="No se presentó" value={num(stats.no_shows)} icon={CalendarX} tone={stats.no_shows ? 'danger' : 'muted'} />
                <StatCard
                    label="Cancel. tardías"
                    value={num(stats.late_cancellations)}
                    icon={Clock}
                    tone={stats.late_cancellations ? 'warning' : 'muted'}
                />
                <StatCard label="Ha pagado" value={clp(stats.spent)} icon={Wallet} tone="success" />
                <StatCard
                    label="Saldo"
                    value={clp(stats.balance)}
                    icon={Wallet}
                    tone={stats.balance > 0 ? 'warning' : 'muted'}
                    hint={stats.balance > 0 ? 'Pendiente de pago' : 'Al día'}
                />
                <StatCard label="Ranking" value={num(stats.ranking_points)} icon={Medal} tone="ball" hint="Puntos vigentes" />
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-5">
                {/* Ficha editable */}
                <form onSubmit={submit} className="bg-card rounded-2xl border p-5 lg:col-span-3">
                    <SectionTitle
                        action={
                            can_edit && (
                                <label
                                    className="text-muted-foreground flex items-center gap-2 text-xs font-medium"
                                    title="Inactivo: no entra al panel del club ni puede reservar en línea o inscribirse en torneos"
                                >
                                    Activo en el club
                                    <Switch checked={form.data.active} onCheckedChange={(v) => form.setData('active', v)} />
                                </label>
                            )
                        }
                    >
                        Ficha del jugador
                    </SectionTitle>
                    <MemberFields
                        data={form.data}
                        setData={form.setData}
                        errors={form.errors}
                        roles={roles}
                        canManageRoles={can_manage_roles}
                        assignable={assignable}
                        readOnly={!can_edit}
                        contactLock={member.contact_lock}
                        emailLocked={member.email_locked}
                    />
                    {(can_edit || can_manage_roles) && (
                        <div className="mt-5 flex justify-end">
                            <Button type="submit" disabled={form.processing || !form.isDirty}>
                                <Save /> Guardar cambios
                            </Button>
                        </div>
                    )}
                </form>

                <div className="space-y-6 lg:col-span-2">
                    {/* Reservas recientes */}
                    <div className="bg-card rounded-2xl border">
                        <div className="border-b px-5 py-4 font-bold">Reservas recientes</div>
                        {reservations.length === 0 ? (
                            <EmptyState icon={CalendarDays} title="Aún no tiene reservas" className="m-5" />
                        ) : (
                            <ul className="max-h-[26rem] divide-y overflow-y-auto">
                                {reservations.map((r) => (
                                    <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                                        <div className="w-14 shrink-0 text-center">
                                            <div className="text-muted-foreground text-[11px] font-semibold uppercase">
                                                {dateLabel(r.date, { day: 'numeric', month: 'short' })}
                                            </div>
                                            <div className="tabular font-display font-bold">{r.start}</div>
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-medium">
                                                {r.court} · {r.minutes} min
                                            </div>
                                            <div className="text-muted-foreground truncate text-xs">
                                                {r.type.label}
                                                {r.coach && ` con ${r.coach.short}`} ·{' '}
                                                {/* Cancelada con cargo: se muestra lo que corresponde pagar, no el total de la reserva. */}
                                                {r.status.value === 'late_cancelled' ? `Cargo ${clp(r.amount_due)}` : clp(r.total)}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end gap-1">
                                            <EnumBadge value={r.status} />
                                            {r.balance > 0 && <span className="text-[11px] font-semibold text-amber-600">Debe {clp(r.balance)}</span>}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {/* Consumos de mesón */}
                    <div className="bg-card rounded-2xl border">
                        <div className="flex items-center justify-between border-b px-5 py-4">
                            <span className="font-bold">Consumos en el mesón</span>
                            <span className="text-muted-foreground text-xs">Total histórico {clp(stats.consumption)}</span>
                        </div>
                        {sales.length === 0 ? (
                            <p className="text-muted-foreground px-5 py-4 text-sm">No tiene consumos registrados.</p>
                        ) : (
                            <ul className="max-h-[22rem] divide-y overflow-y-auto">
                                {sales.map((s) => (
                                    <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                                        <div className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
                                            <ShoppingBag className="size-4" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-medium">
                                                {s.quantity > 1 && `${s.quantity} × `}
                                                {s.concept}
                                            </div>
                                            <div className="text-muted-foreground truncate text-xs">
                                                {s.sold_at} · {clp(s.total)}
                                            </div>
                                        </div>
                                        {s.balance > 0 ? (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-7 border-amber-300 text-amber-700"
                                                onClick={() => setPaying(s)}
                                            >
                                                Cobrar {clp(s.balance)}
                                            </Button>
                                        ) : (
                                            <span className="text-xs font-medium text-emerald-600">Pagado</span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {/* Torneos */}
                    <div className="bg-card rounded-2xl border">
                        <div className="border-b px-5 py-4 font-bold">Inscripciones a torneos</div>
                        {registrations.length === 0 ? (
                            <p className="text-muted-foreground px-5 py-4 text-sm">No se ha inscrito en torneos.</p>
                        ) : (
                            <ul className="divide-y">
                                {registrations.map((g) => (
                                    <li key={g.id} className="flex items-center gap-3 px-5 py-3">
                                        <div className="bg-ball/25 dark:text-ball flex size-9 shrink-0 items-center justify-center rounded-lg text-lime-800">
                                            <Trophy className="size-4" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-semibold">{g.tournament}</div>
                                            <div className="text-muted-foreground truncate text-xs">
                                                {g.category} · {g.name}
                                            </div>
                                        </div>
                                        <EnumBadge value={g.status} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {/* Sanciones */}
                    <div className="bg-card rounded-2xl border">
                        <div className="flex items-center justify-between border-b px-5 py-4">
                            <span className="font-bold">Historial disciplinario</span>
                            {canSanction && (
                                <Link
                                    href={route('admin.sanctions.index', { user: member.id, nombre: member.name })}
                                    className="text-primary text-xs font-semibold hover:underline"
                                >
                                    Aplicar sanción
                                </Link>
                            )}
                        </div>
                        {sanctions.length === 0 ? (
                            <p className="text-muted-foreground px-5 py-4 text-sm">Sin sanciones. ¡Buen compañero de cancha!</p>
                        ) : (
                            <ul className="divide-y">
                                {sanctions.map((s) => (
                                    <li key={s.id} className={cn('px-5 py-3', !s.active && 'opacity-70')}>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <EnumBadge value={s.type} />
                                            <EnumBadge value={s.reason} />
                                            <span
                                                className={cn('ml-auto text-xs font-semibold', s.active ? 'text-rose-600' : 'text-muted-foreground')}
                                            >
                                                {s.status}
                                            </span>
                                        </div>
                                        <p className="mt-1.5 line-clamp-2 text-sm">{s.description}</p>
                                        <div className="text-muted-foreground mt-1 text-xs">
                                            {s.starts_at}
                                            {s.ends_at && ` – ${s.ends_at}`} · {s.scope.label}
                                            {s.applied_by && ` · por ${s.applied_by}`}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </div>
            <PaySaleDialog sale={paying} methods={methods} onClose={() => setPaying(null)} />
        </AdminLayout>
    );
}

/** Cobra un consumo anotado a la cuenta del jugador. */
function PaySaleDialog({ sale, methods, onClose }: { sale: Sale | null; methods: Option[]; onClose: () => void }) {
    const form = useForm({ amount: '' as number | '', method: 'cash' });
    useEffect(() => {
        if (sale) form.setData({ amount: sale.balance, method: methods[0]?.value ?? 'cash' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sale]);
    return (
        <Dialog open={!!sale} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-sm">
                <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (sale) form.post(route('admin.sales.pay', sale.id), { preserveScroll: true, onSuccess: onClose });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Cobrar consumo</DialogTitle>
                        <DialogDescription>
                            {sale?.concept} del {sale?.sold_at}
                        </DialogDescription>
                    </DialogHeader>
                    <Field label="Monto" error={form.errors.amount}>
                        <MoneyInput value={form.data.amount} onChange={(v) => form.setData('amount', v)} />
                    </Field>
                    <Field label="Medio de pago" error={form.errors.method}>
                        <MethodPicker methods={methods} value={form.data.method} onChange={(v) => form.setData('method', v)} />
                    </Field>
                    <DialogFooter>
                        <Button type="submit" disabled={form.processing || !form.data.amount}>
                            Registrar pago
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
