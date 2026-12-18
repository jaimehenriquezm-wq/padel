import { CategorySelect } from '@/components/padel/category-select';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { type FoundPlayer, PlayerSearch } from '@/components/padel/player-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCan } from '@/layouts/admin-layout';
import { clp, initials, multiplierLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Option, Registration } from '@/types';
import { router, useForm, usePage } from '@inertiajs/react';
import { Banknote, Clock, Handshake, Loader2, LogOut, Undo2, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { postJson } from '../reservations/http';
import { AvailabilityDialog } from './availability-dialog';
import { ToggleRow } from './tournament-form-dialog';
import { ACTIVE_REG, type AdminRegistration, type CategoryData, keep, perPlayer, type RegistrationPayment, type ShowProps } from './types';

export function RegistrationsPanel({ category, methods }: { category: CategoryData; methods: Option[] }) {
    const [adding, setAdding] = useState(false);
    const [paying, setPaying] = useState<Registration | null>(null);
    const [refunding, setRefunding] = useState<AdminRegistration | null>(null);
    const [pairing, setPairing] = useState<AdminRegistration | null>(null);
    const [restricting, setRestricting] = useState<AdminRegistration | null>(null);
    const { tournament } = usePage().props as unknown as ShowProps;
    const regs = category.registrations;
    const active = regs.filter((r) => ACTIVE_REG.includes(r.status.value));
    const singles = regs.filter((r) => ACTIVE_REG.includes(r.status.value) && r.looking_for_partner && !r.player2);
    const paid = regs.reduce((s, r) => s + (r.status.value === 'withdrawn' ? 0 : r.paid), 0);
    const owed = regs.reduce((s, r) => s + (r.status.value === 'withdrawn' ? 0 : Math.max(r.balance, 0)), 0);
    const fill = category.capacity ? Math.min(100, (active.length / category.capacity) * 100) : 0;
    const unit = category.is_individual ? 'jugadores' : 'parejas';

    return (
        <div className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-3">
                <div className="bg-card rounded-2xl border p-4">
                    <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                        {category.capacity ? 'Cupos' : 'Inscritos'}
                    </div>
                    <div className="tabular font-display mt-1 text-2xl font-bold">
                        {active.length}
                        <span className="text-muted-foreground text-base"> {category.capacity ? `/ ${category.capacity}` : unit}</span>
                    </div>
                    {category.capacity ? (
                        <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full">
                            <div
                                className={cn('h-full rounded-full', category.spots_left === 0 ? 'bg-amber-500' : 'bg-ball')}
                                style={{ width: `${fill}%` }}
                            />
                        </div>
                    ) : null}
                    <div className="text-muted-foreground mt-1.5 text-xs">
                        {tournament.type.value === 'interclub'
                            ? 'Las parejas del club las inscribes tú aquí; no hay inscripción en línea.'
                            : category.spots_left === null
                              ? 'Sin cupo: el sorteo arma los grupos con las que se inscriban.'
                              : category.spots_left > 0
                                ? `Quedan ${category.spots_left} cupos`
                                : 'Categoría llena: las nuevas van a lista de espera'}
                    </div>
                    {category.champion_points && (
                        <div
                            className="text-muted-foreground mt-1 text-xs"
                            title={`${category.champion_points.percent} % de ${category.champion_points.base} puntos`}
                        >
                            El campeón suma <strong className="text-foreground">{category.champion_points.points} pts</strong> de ranking
                            {category.champion_points.percent !== 100 && ` (${category.champion_points.percent} %)`}
                            {(category.champion_points.multiplier ?? 100) !== 100 &&
                                ` · ${multiplierLabel(category.champion_points.multiplier ?? 100)}`}
                        </div>
                    )}
                </div>
                <div className="bg-card rounded-2xl border p-4">
                    <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Recaudado</div>
                    <div className="tabular font-display mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{clp(paid)}</div>
                    <div className="text-muted-foreground mt-1.5 text-xs">
                        Valor {clp(category.price)} por {category.is_individual ? 'jugador' : 'pareja'}
                        {!category.is_individual && category.price > 0 && ` (${clp(Math.round(category.price / 2))} por persona)`}
                    </div>
                </div>
                <div className="bg-card rounded-2xl border p-4">
                    <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Por cobrar</div>
                    <div className={cn('tabular font-display mt-1 text-2xl font-bold', owed > 0 ? 'text-amber-600' : 'text-muted-foreground')}>
                        {clp(owed)}
                    </div>
                    <div className="text-muted-foreground mt-1.5 text-xs">
                        {owed > 0
                            ? `${regs.filter((r) => r.status.value !== 'withdrawn' && r.balance > 0).length} con saldo pendiente`
                            : 'Todos al día'}
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => setAdding(true)}>
                    <UserPlus /> Inscribir
                </Button>
                {!category.is_individual && singles.length >= 2 && (
                    <ConfirmAction
                        variant="outline"
                        title="Armar parejas"
                        description={`Hay ${singles.length} jugadores buscando pareja. Se juntarán equilibrando niveles según el ranking.`}
                        href={route('admin.categories.pair', { category: category.id })}
                        data={{ balanced: true }}
                        confirmLabel="Armar parejas"
                    >
                        <Handshake /> Armar parejas ({singles.length})
                    </ConfirmAction>
                )}
                {singles.length === 1 && !category.is_individual && <span className="text-muted-foreground text-xs">1 jugador busca pareja.</span>}
            </div>

            {regs.length === 0 ? (
                <EmptyState
                    icon={Users}
                    title={`Aún no hay ${unit} ${category.is_individual ? 'inscritos' : 'inscritas'}`}
                    description="Inscribe desde aquí o comparte la página pública del torneo para que se inscriban solos."
                />
            ) : (
                <div className="bg-card overflow-hidden rounded-2xl border">
                    <div className="bg-muted/40 text-muted-foreground hidden grid-cols-[4rem_1fr_9rem_9rem_auto] gap-3 border-b px-4 py-2 text-[11px] font-bold tracking-wider uppercase md:grid">
                        <span>Cabeza</span>
                        <span>{category.is_individual ? 'Jugador' : 'Pareja'}</span>
                        <span>Estado</span>
                        <span className="text-right">Pago</span>
                        <span className="w-28" />
                    </div>
                    <ul className="divide-y">
                        {regs.map((r) => (
                            <RegistrationRow
                                key={r.id}
                                r={r}
                                canPair={!category.is_individual && !category.has_draw}
                                onPay={() => setPaying(r)}
                                onRefund={() => setRefunding(r)}
                                onPair={() => setPairing(r)}
                                onRestrict={() => setRestricting(r)}
                            />
                        ))}
                    </ul>
                </div>
            )}

            <RegisterDialog open={adding} onOpenChange={setAdding} category={category} methods={methods} />
            <PayDialog reg={paying} onClose={() => setPaying(null)} methods={methods} />
            <RefundDialog reg={refunding} onClose={() => setRefunding(null)} />
            <PartnerDialog reg={pairing} onClose={() => setPairing(null)} />
            <AvailabilityDialog reg={restricting} days={tournament.days ?? [tournament.starts_on]} onClose={() => setRestricting(null)} />
        </div>
    );
}

function RegistrationRow({
    r,
    canPair,
    onPay,
    onRefund,
    onPair,
    onRestrict,
}: {
    r: AdminRegistration;
    canPair: boolean;
    onPay: () => void;
    onRefund: () => void;
    onPair: () => void;
    onRestrict: () => void;
}) {
    const can = useCan();
    const withdrawn = r.status.value === 'withdrawn';
    const [seed, setSeed] = useState(r.seed ? String(r.seed) : '');
    const saveSeed = () => {
        const next = seed === '' ? null : parseInt(seed, 10);
        if (next === r.seed) return;
        router.put(route('admin.registrations.update', { registration: r.id }), { seed: next }, keep);
    };
    const players = [r.player1, r.player2].filter(Boolean);

    return (
        <li
            className={cn(
                'grid grid-cols-[3rem_1fr_auto] items-center gap-3 px-4 py-3 md:grid-cols-[4rem_1fr_9rem_9rem_auto]',
                withdrawn && 'opacity-50',
            )}
        >
            <input
                inputMode="numeric"
                value={seed}
                disabled={withdrawn}
                onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))}
                onBlur={saveSeed}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                placeholder="–"
                title="Cabeza de serie"
                aria-label={`Cabeza de serie de ${r.name}`}
                className="tabular border-input bg-background focus-visible:ring-ring h-9 w-12 rounded-lg border text-center text-sm font-bold focus-visible:ring-2 focus-visible:outline-none"
            />
            <div className="flex min-w-0 items-center gap-3">
                <div className="hidden -space-x-2 sm:flex">
                    {players.map((p) => (
                        <span
                            key={p!.id}
                            className="border-card bg-primary/10 text-primary flex size-8 items-center justify-center rounded-full border-2 text-[11px] font-bold"
                        >
                            {initials(p!.name)}
                        </span>
                    ))}
                </div>
                <div className="min-w-0">
                    <div className="truncate font-semibold">{r.name}</div>
                    <div className="text-muted-foreground truncate text-xs">
                        {r.full_name}
                        {r.looking_for_partner && !r.player2 && <span className="ml-1 font-semibold text-sky-600">· Busca pareja</span>}
                    </div>
                    {r.unavailability_text && (
                        <button
                            type="button"
                            onClick={onRestrict}
                            className="mt-0.5 flex max-w-full items-center gap-1 truncate text-left text-xs font-medium text-amber-700 hover:underline dark:text-amber-400"
                            title="Editar restricciones horarias"
                        >
                            <Clock className="size-3 shrink-0" /> <span className="truncate">{r.unavailability_text}</span>
                        </button>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 md:hidden">
                        <EnumBadge value={r.status} />
                        <span className={cn('tabular text-xs font-semibold', r.balance > 0 ? 'text-amber-600' : 'text-emerald-600')}>
                            {r.balance > 0 ? `Debe ${clp(r.balance)}` : 'Pagado'}
                        </span>
                    </div>
                </div>
            </div>
            <div className="hidden md:block">
                <EnumBadge value={r.status} />
            </div>
            <div className="hidden text-right md:block">
                <div className="tabular text-sm font-semibold">{clp(r.paid)}</div>
                <div className={cn('tabular text-xs', r.balance > 0 ? 'font-semibold text-amber-600' : 'text-emerald-600')}>
                    {r.balance > 0 ? `Saldo ${clp(r.balance)}` : r.price > 0 ? 'Pagado' : 'Sin costo'}
                </div>
                {r.balance > 0 && r.paid > 0 && !withdrawn && (
                    <div className="text-muted-foreground tabular text-[11px]">
                        {perPlayer(r)
                            .map((p) => `${p.short} ${p.owes > 0 ? clp(p.owes) : '✓'}`)
                            .join(' · ')}
                    </div>
                )}
            </div>
            <div className="flex w-auto items-center justify-end gap-1 md:min-w-28">
                {canPair && !withdrawn && r.looking_for_partner && !r.player2 && (
                    <Button size="sm" variant="outline" onClick={onPair} className="h-8 px-2.5" title="Asignar pareja">
                        <Handshake /> <span className="hidden sm:inline">Pareja</span>
                    </Button>
                )}
                {!withdrawn && (
                    <Button
                        size="icon"
                        variant="ghost"
                        onClick={onRestrict}
                        className={cn('size-8', r.unavailability_text ? 'text-amber-600' : 'text-muted-foreground')}
                        title="Restricciones horarias"
                        aria-label="Restricciones horarias"
                    >
                        <Clock />
                    </Button>
                )}
                {!withdrawn && r.balance > 0 && can('payments.collect') && (
                    <Button size="sm" variant="outline" onClick={onPay} className="h-8 px-2.5">
                        <Banknote /> <span className="hidden sm:inline">Cobrar</span>
                    </Button>
                )}
                {r.payments.length > 0 && can('payments.refund') && (
                    <Button
                        size="icon"
                        variant="ghost"
                        onClick={onRefund}
                        className="text-muted-foreground size-8"
                        title="Reembolsar pagos"
                        aria-label="Reembolsar pagos"
                    >
                        <Undo2 />
                    </Button>
                )}
                {!withdrawn && (
                    <ConfirmAction
                        size="icon"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive size-8"
                        title={`Retirar a ${r.name}`}
                        description="Libera su cupo; si hay lista de espera, sube la siguiente inscripción. Los pagos quedan registrados."
                        href={route('admin.registrations.withdraw', { registration: r.id })}
                        reasonLabel="Motivo (opcional)"
                        destructive
                        confirmLabel="Retirar"
                        aria-label="Retirar"
                    >
                        <LogOut />
                    </ConfirmAction>
                )}
            </div>
        </li>
    );
}

function RegisterDialog({
    open,
    onOpenChange,
    category,
    methods,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    category: CategoryData;
    methods: Option[];
}) {
    const [p1, setP1] = useState<FoundPlayer | null>(null);
    const [p2, setP2] = useState<FoundPlayer | null>(null);
    const form = useForm({
        player1_id: null as number | null,
        player2_id: null as number | null,
        looking_for_partner: false as boolean,
        pay_amount: '' as number | '',
        pay_method: methods[0]?.value ?? 'cash',
        pay_user: '' as '' | 'p1' | 'p2',
        notes: '',
    });
    const { data, setData, errors, processing } = form;
    const pairs = !category.is_individual;
    const can = useCan();
    const canCollect = can('payments.collect');
    // Alta rápida de un jugador que todavía no está en el club (con correo y teléfono, para avisarle).
    const canCreate = can('members.manage');
    const [creating, setCreating] = useState<{ slot: 1 | 2; name: string } | null>(null);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({
            ...d,
            player1_id: p1?.id ?? null,
            player2_id: pairs && !d.looking_for_partner ? (p2?.id ?? null) : null,
            pay_amount: !canCollect || d.pay_amount === '' ? null : d.pay_amount,
            pay_user: d.pay_user === 'p1' ? (p1?.id ?? null) : d.pay_user === 'p2' ? (p2?.id ?? null) : null,
        }));
        form.post(route('admin.registrations.store', { category: category.id }), {
            ...keep,
            onSuccess: (page) => {
                if ((page.props.flash as { error?: string | null })?.error) return;
                form.reset();
                setP1(null);
                setP2(null);
                onOpenChange(false);
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Inscribir en {category.full_name}</DialogTitle>
                    <DialogDescription>
                        {category.spots_left === null
                            ? 'Sin cupo.'
                            : category.spots_left > 0
                              ? `Quedan ${category.spots_left} cupos.`
                              : 'La categoría está llena: la inscripción quedará en lista de espera.'}{' '}
                        Se envía un aviso por correo a los jugadores.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="grid gap-4">
                    <Field label={pairs ? 'Jugador 1' : 'Jugador'} error={errors.player1_id}>
                        <PlayerSearch
                            value={p1}
                            onChange={setP1}
                            exclude={p2 ? [p2.id] : []}
                            onCreate={canCreate ? (name) => setCreating({ slot: 1, name }) : undefined}
                        />
                    </Field>
                    {creating?.slot === 1 && (
                        <NewPlayerForm
                            initialName={creating.name}
                            gender={category.gender.value}
                            onCancel={() => setCreating(null)}
                            onCreated={(u) => {
                                setP1(u);
                                setCreating(null);
                            }}
                        />
                    )}
                    {pairs && (
                        <>
                            <ToggleRow
                                label="Busca pareja"
                                hint="Se inscribe solo y se le asigna pareja después."
                                checked={data.looking_for_partner}
                                onChange={(v) => setData('looking_for_partner', v)}
                            />
                            {!data.looking_for_partner && (
                                <Field label="Jugador 2" error={errors.player2_id}>
                                    <PlayerSearch
                                        value={p2}
                                        onChange={setP2}
                                        exclude={p1 ? [p1.id] : []}
                                        placeholder="Buscar compañero…"
                                        onCreate={canCreate ? (name) => setCreating({ slot: 2, name }) : undefined}
                                    />
                                </Field>
                            )}
                            {!data.looking_for_partner && creating?.slot === 2 && (
                                <NewPlayerForm
                                    initialName={creating.name}
                                    gender={category.gender.value}
                                    onCancel={() => setCreating(null)}
                                    onCreated={(u) => {
                                        setP2(u);
                                        setCreating(null);
                                    }}
                                />
                            )}
                        </>
                    )}
                    {canCollect && category.price > 0 && (
                        <div className="bg-muted/30 rounded-2xl border p-4">
                            <div className="mb-3 flex items-center justify-between">
                                <span className="text-sm font-bold">Pago ahora (opcional)</span>
                                {category.price > 0 && (
                                    <button
                                        type="button"
                                        className="text-primary text-xs font-semibold hover:underline"
                                        onClick={() => setData((d) => ({ ...d, pay_amount: category.price, pay_user: '' }))}
                                    >
                                        Total {clp(category.price)}
                                    </button>
                                )}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <Field error={errors.pay_amount}>
                                    <MoneyInput value={data.pay_amount} onChange={(v) => setData('pay_amount', v)} placeholder="0" />
                                </Field>
                                <Field error={errors.pay_method}>
                                    <NativeSelect value={data.pay_method} onChange={(e) => setData('pay_method', e.target.value)}>
                                        {methods.map((m) => (
                                            <option key={m.value} value={m.value}>
                                                {m.label}
                                            </option>
                                        ))}
                                    </NativeSelect>
                                </Field>
                            </div>
                            {pairs && p1 && p2 && !data.looking_for_partner && (
                                <Field label="¿Quién paga?" className="mt-3" hint="Con «Los dos» se anota la mitad a cada jugador.">
                                    <NativeSelect
                                        value={data.pay_user}
                                        onChange={(e) => {
                                            const v = e.target.value as '' | 'p1' | 'p2';
                                            setData((d) => ({
                                                ...d,
                                                pay_user: v as never,
                                                pay_amount: v ? Math.floor(category.price / 2) : category.price,
                                            }));
                                        }}
                                    >
                                        <option value="">Los dos</option>
                                        <option value="p1">{p1.name}</option>
                                        <option value="p2">{p2.name}</option>
                                    </NativeSelect>
                                </Field>
                            )}
                        </div>
                    )}
                    <Field label="Notas" error={errors.notes}>
                        <Input value={data.notes} onChange={(e) => setData('notes', e.target.value)} placeholder="Opcional" />
                    </Field>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={processing || !p1 || (pairs && !data.looking_for_partner && !p2)}>
                            {processing && <Loader2 className="animate-spin" />}
                            Inscribir
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function PayDialog({ reg, onClose, methods }: { reg: Registration | null; onClose: () => void; methods: Option[] }) {
    return (
        <Dialog open={!!reg} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-sm">{reg && <PayForm key={reg.id} reg={reg} onClose={onClose} methods={methods} />}</DialogContent>
        </Dialog>
    );
}

function PayForm({ reg, onClose, methods }: { reg: Registration & { payments?: RegistrationPayment[] }; onClose: () => void; methods: Option[] }) {
    // Pareja completa: se cobra por persona (la mitad a cada uno) para saber quién pagó.
    const people = perPlayer(reg);
    const first = people.find((p) => p.owes > 0);
    const form = useForm({
        amount: (first ? Math.min(first.owes, reg.balance) : reg.balance) as number | '',
        method: methods[0]?.value ?? 'cash',
        user_id: (first?.id ?? null) as number | null,
    });
    const { data, setData, errors, processing } = form;
    const pick = (id: number | null) => {
        const p = people.find((x) => x.id === id);
        setData((d) => ({ ...d, user_id: id, amount: p ? Math.min(p.owes, reg.balance) : reg.balance }));
    };
    return (
        <>
            <DialogHeader>
                <DialogTitle className="font-display text-xl">Cobrar inscripción</DialogTitle>
                <DialogDescription>
                    {reg.name} · saldo {clp(reg.balance)}
                </DialogDescription>
            </DialogHeader>
            <form
                className="grid gap-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    form.post(route('admin.registrations.pay', { registration: reg.id }), { ...keep, onSuccess: onClose });
                }}
            >
                {people.length > 0 && (
                    <Field label="¿Quién paga?" error={errors.user_id}>
                        <div className="grid gap-2">
                            {people.map((p) => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => pick(p.id)}
                                    className={cn(
                                        'flex items-center justify-between rounded-xl border px-3 py-2 text-left text-sm transition',
                                        data.user_id === p.id ? 'border-primary bg-primary/5 ring-primary/30 ring-2' : 'hover:border-primary/40',
                                    )}
                                >
                                    <span className="truncate font-semibold">{p.name}</span>
                                    <span className={cn('tabular shrink-0 text-xs', p.owes > 0 ? 'text-amber-600' : 'text-emerald-600')}>
                                        {p.owes > 0 ? `debe ${clp(p.owes)}` : 'pagado'}
                                    </span>
                                </button>
                            ))}
                            <button
                                type="button"
                                onClick={() => pick(null)}
                                className={cn(
                                    'rounded-xl border px-3 py-2 text-left text-sm font-semibold transition',
                                    data.user_id === null ? 'border-primary bg-primary/5 ring-primary/30 ring-2' : 'hover:border-primary/40',
                                )}
                            >
                                Los dos juntos <span className="text-muted-foreground text-xs font-normal">(se anota la mitad a cada uno)</span>
                            </button>
                        </div>
                    </Field>
                )}
                <Field label="Monto" error={errors.amount}>
                    <MoneyInput value={data.amount} onChange={(v) => setData('amount', v)} autoFocus />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                    {methods.map((m) => (
                        <button
                            key={m.value}
                            type="button"
                            onClick={() => setData('method', m.value)}
                            className={cn(
                                'rounded-xl border px-3 py-2 text-sm font-semibold transition',
                                data.method === m.value ? 'border-primary bg-primary/5 ring-primary/30 ring-2' : 'hover:border-primary/40',
                            )}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>
                {errors.method && <p className="text-destructive text-sm">{errors.method}</p>}
                <DialogFooter className="gap-2">
                    <Button type="button" variant="outline" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" disabled={processing || !data.amount}>
                        {processing && <Loader2 className="animate-spin" />}
                        Registrar pago
                    </Button>
                </DialogFooter>
            </form>
        </>
    );
}

function RefundDialog({ reg, onClose }: { reg: AdminRegistration | null; onClose: () => void }) {
    return (
        <Dialog open={!!reg} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                {reg && (
                    <>
                        <DialogHeader>
                            <DialogTitle className="font-display text-xl">Reembolsar pagos</DialogTitle>
                            <DialogDescription>
                                {reg.name} · pagado {clp(reg.paid)}. El reembolso queda registrado y descuenta lo pagado de la inscripción.
                            </DialogDescription>
                        </DialogHeader>
                        {reg.payments.length === 0 ? (
                            <p className="text-muted-foreground text-sm">No quedan pagos vigentes.</p>
                        ) : (
                            <ul className="divide-y rounded-xl border">
                                {reg.payments.map((p) => (
                                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                                        <div className="min-w-0">
                                            <div className="tabular font-semibold">{clp(p.amount)}</div>
                                            <div className="text-muted-foreground text-xs">
                                                {p.method ?? 'Pago'} · {p.at}
                                            </div>
                                        </div>
                                        <ConfirmAction
                                            size="sm"
                                            variant="outline"
                                            title={`Reembolsar ${clp(p.amount)}`}
                                            description="Devuelve este pago al jugador. Indica el motivo para el registro."
                                            href={route('admin.registrations.refund', { registration: reg.id, payment: p.id })}
                                            reasonLabel="Motivo"
                                            reasonRequired
                                            destructive
                                            confirmLabel="Reembolsar"
                                        >
                                            <Undo2 /> Reembolsar
                                        </ConfirmAction>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={onClose}>
                                Cerrar
                            </Button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

function PartnerDialog({ reg, onClose }: { reg: AdminRegistration | null; onClose: () => void }) {
    return (
        <Dialog open={!!reg} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">{reg && <PartnerForm key={reg.id} reg={reg} onClose={onClose} />}</DialogContent>
        </Dialog>
    );
}

function PartnerForm({ reg, onClose }: { reg: AdminRegistration; onClose: () => void }) {
    const [partner, setPartner] = useState<FoundPlayer | null>(null);
    const form = useForm({ player2_id: null as number | null });
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform(() => ({ player2_id: partner?.id ?? null }));
        form.post(route('admin.registrations.partner', { registration: reg.id }), {
            ...keep,
            onSuccess: (page) => {
                if ((page.props.flash as { error?: string | null })?.error) return;
                onClose();
            },
        });
    };
    return (
        <form onSubmit={submit} className="grid gap-4">
            <DialogHeader>
                <DialogTitle className="font-display text-xl">Asignar pareja</DialogTitle>
                <DialogDescription>
                    {reg.player1?.name ?? reg.name} se inscribió buscando pareja. Si el compañero también estaba inscrito solo, se juntan ambas
                    inscripciones.
                </DialogDescription>
            </DialogHeader>
            <Field label="Pareja" error={form.errors.player2_id}>
                <PlayerSearch value={partner} onChange={setPartner} exclude={reg.player1 ? [reg.player1.id] : []} placeholder="Buscar compañero…" />
            </Field>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={form.processing || !partner}>
                    {form.processing && <Loader2 className="animate-spin" />}
                    Asignar pareja
                </Button>
            </DialogFooter>
        </form>
    );
}

/** Alta rápida de un jugador nuevo desde la inscripción: con su correo le llegan la inscripción, el cuadro y sus horarios. */
function NewPlayerForm({
    initialName,
    gender,
    onCreated,
    onCancel,
}: {
    initialName: string;
    gender: string;
    onCreated: (u: FoundPlayer) => void;
    onCancel: () => void;
}) {
    const [d, setD] = useState({
        name: initialName,
        email: '',
        phone: '',
        category: '',
        gender: gender === 'male' || gender === 'female' ? gender : '',
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value });

    const save = async () => {
        setBusy(true);
        setError(null);
        try {
            const u = await postJson<FoundPlayer>(route('admin.members.store'), {
                ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== '')),
                roles: ['jugador'],
            });
            onCreated(u);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="bg-muted/30 grid gap-3 rounded-2xl border p-4">
            <div>
                <div className="text-sm font-bold">Jugador nuevo</div>
                <p className="text-muted-foreground text-xs">
                    Con su correo le llega la confirmación de la inscripción, el cuadro y los horarios de sus partidos.
                </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nombre y apellido">
                    <Input value={d.name} onChange={set('name')} />
                </Field>
                <Field label="Correo">
                    <Input type="email" value={d.email} onChange={set('email')} placeholder="nombre@correo.cl" />
                </Field>
                <Field label="Teléfono">
                    <Input inputMode="tel" value={d.phone} onChange={set('phone')} placeholder="+56 9 1234 5678" />
                </Field>
                <Field label="Categoría">
                    <CategorySelect
                        value={d.category}
                        onChange={(v) => setD({ ...d, category: v })}
                        gender={d.gender === 'male' || d.gender === 'female' ? d.gender : null}
                    />
                </Field>
                <Field label="Género">
                    <NativeSelect value={d.gender} onChange={set('gender')}>
                        <option value="">—</option>
                        <option value="male">Masculino</option>
                        <option value="female">Femenino</option>
                    </NativeSelect>
                </Field>
            </div>
            {error && <p className="text-destructive text-sm">{error}</p>}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button type="button" size="sm" onClick={save} disabled={busy || d.name.trim().length < 3}>
                    {busy ? <Loader2 className="animate-spin" /> : <UserPlus />} Registrar jugador
                </Button>
            </div>
        </div>
    );
}
