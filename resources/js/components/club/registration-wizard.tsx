import { isLocked, LockNote, SimpleUnavailability } from '@/components/club/simple-unavailability';
import { CategorySelect } from '@/components/padel/category-select';
import { Field } from '@/components/padel/field';
import { PlayerAvatar } from '@/components/padel/player-avatar';
import { describeUnavailability, UnavailabilityEditor } from '@/components/padel/unavailability-editor';
import { describeMixedLevels } from '@/components/tournament-admin/mixed-levels';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuthLinks } from '@/lib/auth-links';
import { clp, dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { MixedLevels, SharedData, Unavailability } from '@/types';
import { useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    Loader2,
    Mail,
    MessageCircle,
    Search,
    Users,
    UserSearch,
    Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

/** Lo que el asistente necesita de cada categoría (lo entrega Public\TournamentController@show). */
export interface RegistrableCategory {
    id: number;
    name: string;
    full_name: string;
    price: number;
    capacity: number | null;
    /** null = sin cupo. */
    spots_left: number | null;
    is_individual: boolean;
    gender?: { value: string };
    registration_open: boolean;
    how_to_play?: string;
    mixed_levels?: MixedLevels | null;
    /** null = puede inscribirse; texto = por qué no (reglas de categoría del club). */
    my_eligibility?: string | null;
    my_registration: unknown | null;
}

export interface RegistrableTournament {
    name: string;
    slug: string;
    allow_unavailability?: boolean;
    require_accounts?: boolean;
    unavailability_mode?: 'simple' | 'flexible';
    unavailability_until?: string | null;
    days?: string[];
    payment_info?: string | null;
}

type Unavailable = Unavailability;

type PartnerMode = 'search' | 'invite' | 'looking';

interface FoundPartner {
    id: number;
    name: string;
    photo: string | null;
    category: string | null;
    warning: string | null;
}

/** Franjas rápidas para «¿cuándo NO pueden jugar?». */
const SLOTS: { key: string; label: string; hint: string; from: string | null; to: string | null }[] = [
    { key: 'all', label: 'Todo el día', hint: '', from: null, to: null },
    { key: 'morning', label: 'Mañana', hint: 'antes de 13:00', from: null, to: '13:00' },
    { key: 'afternoon', label: 'Tarde', hint: '13:00 a 19:00', from: '13:00', to: '19:00' },
    { key: 'night', label: 'Noche', hint: 'desde 19:00', from: '19:00', to: null },
];

const slotOf = (u: Unavailable) => SLOTS.find((s) => s.from === u.from && s.to === u.to)?.key ?? 'custom';

/**
 * Inscripción del jugador en pasos simples: categoría → pareja → cuándo no pueden jugar → confirmar.
 * Las reglas (elegibilidad, cupos, restricciones) las valida el servidor; aquí sólo se informan.
 */
export function RegistrationWizard({
    open,
    onOpenChange,
    tournament,
    categories,
    initialCategoryId,
    askCategory = false,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: RegistrableTournament;
    categories: RegistrableCategory[];
    initialCategoryId?: number;
    askCategory?: boolean;
    /** @deprecated Las categorías salen de las escalas del club (prop compartida). */
    categoryOptions?: string[];
}) {
    const choices = categories.filter((c) => c.registration_open && !c.my_registration);
    const form = useForm<{
        category_id: number | null;
        partner_id: number | null;
        partner_email: string;
        partner_name: string;
        looking_for_partner: boolean;
        unavailability: Unavailable[];
        player_category: string;
    }>({
        category_id: initialCategoryId ?? (choices.length === 1 ? choices[0].id : null),
        partner_id: null,
        partner_email: '',
        partner_name: '',
        looking_for_partner: false,
        unavailability: [],
        player_category: '',
    });
    const { data, setData, errors, processing } = form;
    const err = errors as Record<string, string | undefined>;
    const [mode, setMode] = useState<PartnerMode>('search');
    const needsAccount = tournament.require_accounts !== false;
    const [partner, setPartner] = useState<FoundPartner | null>(null);
    const [step, setStep] = useState(1);
    const [serverError, setServerError] = useState<string | null>(null);

    const category = categories.find((c) => c.id === data.category_id) ?? null;
    const individual = !!category?.is_individual;
    const askTimes = tournament.allow_unavailability !== false && (tournament.days?.length ?? 0) > 0;
    const steps = useMemo(
        () => ['category', ...(individual ? [] : ['partner']), ...(askTimes ? ['times'] : []), 'confirm'] as const,
        [individual, askTimes],
    );
    const current = steps[Math.min(step, steps.length) - 1];

    useEffect(() => {
        if (open) {
            setStep(1);
            setServerError(null);
            form.clearErrors();
            if (initialCategoryId) setData('category_id', initialCategoryId);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, initialCategoryId]);

    // No se avanza con una categoría o una pareja que el club no aceptaría: el aviso explica por qué.
    // (Si el jugador todavía está declarando su categoría, el aviso puede cambiar al guardarla: se deja seguir.)
    const partnerReady =
        individual ||
        (mode === 'looking' ? true : mode === 'search' ? !!partner && !partner.warning : needsAccount ? false : data.partner_email.trim() !== '');
    const categoryReady = !!category && (!category.my_eligibility || askCategory);
    const canNext = current === 'category' ? categoryReady : current === 'partner' ? partnerReady : true;

    const go = (d: number) => {
        setServerError(null);
        setStep((s) => Math.max(1, Math.min(steps.length, s + d)));
    };

    const submit = () => {
        setServerError(null);
        form.transform((d) => ({
            category_id: d.category_id,
            partner_id: !individual && mode === 'search' ? (partner?.id ?? null) : null,
            partner_email: !individual && mode === 'invite' ? d.partner_email.trim() : '',
            partner_name: !individual && mode === 'invite' ? d.partner_name.trim() : '',
            looking_for_partner: !individual && mode === 'looking',
            unavailability: askTimes ? d.unavailability : [],
            player_category: askCategory ? d.player_category : '',
        }));
        form.post(route('club.tournaments.register', { tournament: tournament.slug }), {
            preserveScroll: true,
            onSuccess: (page) => {
                const error = (page.props as unknown as SharedData).flash?.error;
                if (error) {
                    setServerError(error);
                    return;
                }
                onOpenChange(false);
                form.reset();
                setPartner(null);
                setMode('search');
            },
            onError: (errs) => {
                const keys = Object.keys(errs);
                const target = keys.some((k) => k === 'category_id' || k === 'player_category')
                    ? 'category'
                    : keys.some((k) => k.startsWith('partner') || k === 'looking_for_partner')
                      ? 'partner'
                      : keys.some((k) => k.startsWith('unavailability'))
                        ? 'times'
                        : null;
                const idx = target ? steps.indexOf(target as never) : -1;
                if (idx >= 0) setStep(idx + 1);
            },
        });
    };

    const full = !!category && category.spots_left !== null && category.spots_left <= 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Inscripción · {tournament.name}</DialogTitle>
                    <DialogDescription>
                        Paso {Math.min(step, steps.length)} de {steps.length}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex gap-1.5" aria-hidden>
                    {steps.map((s, i) => (
                        <span key={s} className={cn('h-1.5 flex-1 rounded-full', i < step ? 'bg-club' : 'bg-muted')} />
                    ))}
                </div>

                {current === 'category' && (
                    <div className="grid gap-4">
                        <h3 className="font-bold">¿En qué categoría juegas?</h3>
                        {askCategory && (
                            <Field
                                label="Tu categoría de juego"
                                error={err.player_category}
                                hint="La usamos para armar partidos parejos. Si no la sabes, elige «No sé»: el club te la asignará."
                            >
                                <CategorySelect
                                    value={data.player_category}
                                    onChange={(v) => setData('player_category', v)}
                                    gender={category?.gender?.value === 'male' || category?.gender?.value === 'female' ? category.gender.value : null}
                                />
                            </Field>
                        )}
                        <div className="grid gap-2">
                            {categories
                                .filter((c) => c.registration_open || c.my_registration)
                                .map((c) => {
                                    const mine = !!c.my_registration;
                                    const blocked = !!c.my_eligibility;
                                    const on = data.category_id === c.id;
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            disabled={mine}
                                            onClick={() => setData('category_id', c.id)}
                                            className={cn(
                                                'rounded-xl border p-3 text-left transition disabled:opacity-50',
                                                on ? 'border-club bg-club/5 ring-club/30 ring-2' : 'hover:border-club/40',
                                            )}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <span className="font-bold">{c.full_name}</span>
                                                <span className="text-sm font-semibold whitespace-nowrap">
                                                    {c.price > 0 ? clp(c.price) : 'Gratis'}
                                                    <span className="text-muted-foreground text-xs font-normal">
                                                        {c.price > 0 ? (c.is_individual ? ' c/u' : ' pareja') : ''}
                                                    </span>
                                                </span>
                                            </div>
                                            {c.how_to_play && <div className="text-muted-foreground mt-0.5 text-xs">{c.how_to_play}</div>}
                                            {describeMixedLevels(c.mixed_levels) && (
                                                <div className="text-muted-foreground mt-0.5 text-xs">{describeMixedLevels(c.mixed_levels)}</div>
                                            )}
                                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                                {mine ? (
                                                    <span className="text-club font-semibold">Ya estás inscrito</span>
                                                ) : c.spots_left === null ? null : c.spots_left > 0 ? (
                                                    <span className="text-muted-foreground">
                                                        Quedan {c.spots_left} {c.spots_left === 1 ? 'cupo' : 'cupos'}
                                                    </span>
                                                ) : (
                                                    <span className="font-semibold text-amber-600">Llena: quedarías en lista de espera</span>
                                                )}
                                                {!mine && !blocked && (
                                                    <span className="text-club inline-flex items-center gap-1 font-semibold">
                                                        <Check className="size-3" /> Puedes jugarla
                                                    </span>
                                                )}
                                            </div>
                                            {!mine && blocked && (
                                                <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-300">
                                                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {c.my_eligibility}
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                        </div>
                        {err.category_id && <p className="text-destructive text-sm">{err.category_id}</p>}
                    </div>
                )}

                {current === 'partner' && category && (
                    <PartnerStep
                        tournament={tournament}
                        categoryId={category.id}
                        mode={mode}
                        setMode={setMode}
                        partner={partner}
                        setPartner={setPartner}
                        email={data.partner_email}
                        name={data.partner_name}
                        setEmail={(v) => setData('partner_email', v)}
                        setName={(v) => setData('partner_name', v)}
                        errors={err}
                    />
                )}

                {current === 'times' && (
                    <TimesStep
                        simple={tournament.unavailability_mode !== 'flexible'}
                        until={tournament.unavailability_until}
                        days={tournament.days ?? []}
                        value={data.unavailability}
                        onChange={(v) => setData('unavailability', v)}
                        errors={err}
                    />
                )}

                {current === 'confirm' && category && (
                    <div className="grid gap-4">
                        <h3 className="font-bold">Revisa y confirma</h3>
                        <dl className="bg-muted/30 grid gap-3 rounded-xl border p-4 text-sm">
                            <Row label="Categoría">{category.full_name}</Row>
                            {!individual && (
                                <Row label="Pareja">
                                    {mode === 'looking'
                                        ? 'Busco pareja: el club te ayudará a encontrar una de tu nivel.'
                                        : mode === 'search'
                                          ? partner?.name
                                          : `${data.partner_name || data.partner_email} (le avisaremos por correo)`}
                                </Row>
                            )}
                            {askTimes && (
                                <Row label="No pueden jugar">
                                    {describeUnavailability(data.unavailability) ?? 'Pueden jugar cualquier día y hora.'}
                                </Row>
                            )}
                            <Row label="Valor">
                                {category.price > 0 ? `${clp(category.price)} ${individual ? 'por jugador' : 'por pareja'}` : 'Gratis'}
                            </Row>
                        </dl>
                        {category.price > 0 && (
                            <div className="flex items-start gap-3 rounded-xl border p-3 text-sm">
                                <Wallet className="text-club mt-0.5 size-5 shrink-0" />
                                <div>
                                    <div className="font-semibold">Cómo se paga</div>
                                    <div className="text-muted-foreground whitespace-pre-line">
                                        {tournament.payment_info || 'En el club, antes de tu primer partido.'}
                                    </div>
                                </div>
                            </div>
                        )}
                        {full && (
                            <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                                La categoría está llena: quedarás en lista de espera y te avisaremos si se libera un cupo.
                            </p>
                        )}
                    </div>
                )}

                {serverError && (
                    <div className="text-destructive flex items-start gap-2 rounded-xl border border-current/20 bg-current/5 px-3 py-2 text-sm">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {serverError}
                    </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                    <Button type="button" variant="outline" onClick={() => (step === 1 ? onOpenChange(false) : go(-1))}>
                        {step === 1 ? (
                            'Cancelar'
                        ) : (
                            <>
                                <ArrowLeft /> Atrás
                            </>
                        )}
                    </Button>
                    {current === 'confirm' ? (
                        <Button type="button" onClick={submit} disabled={processing} className="bg-club hover:bg-club/90 text-white">
                            {processing ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                            {full ? 'Entrar a lista de espera' : 'Inscribirme'}
                        </Button>
                    ) : (
                        <Button type="button" onClick={() => go(1)} disabled={!canNext} className="bg-club hover:bg-club/90 text-white">
                            Continuar <ArrowRight />
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

/* ───────────────────────── Pareja ───────────────────────── */

function PartnerStep({
    tournament,
    categoryId,
    mode,
    setMode,
    partner,
    setPartner,
    email,
    name,
    setEmail,
    setName,
    errors,
}: {
    tournament: RegistrableTournament;
    categoryId: number;
    mode: PartnerMode;
    setMode: (m: PartnerMode) => void;
    partner: FoundPartner | null;
    setPartner: (p: FoundPartner | null) => void;
    email: string;
    name: string;
    setEmail: (v: string) => void;
    setName: (v: string) => void;
    errors: Record<string, string | undefined>;
}) {
    const needsAccount = tournament.require_accounts !== false;
    const authLinks = useAuthLinks();
    const tabs: { key: PartnerMode; label: string; icon: typeof Search }[] = [
        { key: 'search', label: 'Buscar', icon: Search },
        { key: 'invite', label: 'Invitar', icon: Mail },
        { key: 'looking', label: 'Busco pareja', icon: UserSearch },
    ];
    return (
        <div className="grid gap-4">
            <h3 className="font-bold">¿Con quién juegas?</h3>
            <div className="bg-muted grid grid-cols-3 gap-1 rounded-xl p-1">
                {tabs.map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        onClick={() => setMode(t.key)}
                        className={cn(
                            'flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition sm:text-sm',
                            mode === t.key ? 'bg-background shadow-sm' : 'text-muted-foreground',
                        )}
                    >
                        <t.icon className="size-4" /> {t.label}
                    </button>
                ))}
            </div>

            {mode === 'search' && (
                <PartnerSearch tournament={tournament} categoryId={categoryId} value={partner} onChange={setPartner} error={errors.partner_id} />
            )}
            {mode === 'invite' && needsAccount && (
                <div className="grid gap-3 rounded-xl border p-4 text-sm">
                    <p>
                        <strong>Los dos deben tener su cuenta para inscribirse.</strong> Mándale el enlace a tu pareja para que se registre (es
                        gratis). Cuando esté lista, vuelve aquí y búscala por su nombre en «Buscar».
                    </p>
                    <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700">
                        <a
                            href={`https://wa.me/?text=${encodeURIComponent(
                                `¡Hola! Juguemos juntos «${tournament.name}». Para inscribirnos necesitas tu cuenta; créala aquí: ${authLinks.register}`,
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                        >
                            <MessageCircle /> Enviar enlace por WhatsApp
                        </a>
                    </Button>
                </div>
            )}
            {mode === 'invite' && !needsAccount && (
                <div className="grid gap-3">
                    <p className="text-muted-foreground text-sm">
                        ¿Tu pareja aún no está en el club? Escribe su correo: le avisamos y le creamos su cuenta.
                    </p>
                    <Field label="Correo de tu pareja" error={errors.partner_email}>
                        <Input
                            type="email"
                            inputMode="email"
                            autoComplete="off"
                            placeholder="pareja@correo.cl"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </Field>
                    <Field label="Nombre de tu pareja" error={errors.partner_name}>
                        <Input placeholder="Nombre y apellido" value={name} onChange={(e) => setName(e.target.value)} />
                    </Field>
                </div>
            )}
            {mode === 'looking' && (
                <div className="bg-club/5 border-club/30 flex items-start gap-3 rounded-xl border p-4 text-sm">
                    <Users className="text-club mt-0.5 size-5 shrink-0" />
                    <div>
                        <div className="font-semibold">Te inscribes solo</div>
                        <div className="text-muted-foreground">
                            El club te juntará con otra persona que también busque pareja, de un nivel parecido. Te avisaremos por correo.
                        </div>
                    </div>
                </div>
            )}
            {errors.looking_for_partner && <p className="text-destructive text-sm">{errors.looking_for_partner}</p>}
        </div>
    );
}

function PartnerSearch({
    tournament,
    categoryId,
    value,
    onChange,
    error,
}: {
    tournament: RegistrableTournament;
    categoryId: number;
    value: FoundPartner | null;
    onChange: (p: FoundPartner | null) => void;
    error?: string;
}) {
    const [q, setQ] = useState('');
    const [results, setResults] = useState<FoundPartner[]>([]);
    const [loading, setLoading] = useState(false);
    const timer = useRef<number>(undefined);

    useEffect(() => {
        window.clearTimeout(timer.current);
        if (q.trim().length < 2) {
            setResults([]);
            return;
        }
        timer.current = window.setTimeout(async () => {
            setLoading(true);
            try {
                const res = await fetch(route('club.tournaments.partners', { tournament: tournament.slug, q, category_id: categoryId }), {
                    headers: { Accept: 'application/json' },
                });
                if (res.ok) setResults(await res.json());
            } finally {
                setLoading(false);
            }
        }, 220);
        return () => window.clearTimeout(timer.current);
    }, [q, categoryId, tournament.slug]);

    if (value) {
        return (
            <div className="grid gap-2">
                <div className="border-club bg-club/5 flex items-center gap-3 rounded-xl border p-3">
                    <PlayerAvatar name={value.name} photo={value.photo} />
                    <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{value.name}</div>
                        <div className="text-muted-foreground text-xs">{value.category ? `Juega ${value.category}` : 'Sin categoría'}</div>
                    </div>
                    <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
                        Cambiar
                    </Button>
                </div>
                {value.warning && (
                    <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {value.warning}
                    </p>
                )}
                {error && <p className="text-destructive text-sm">{error}</p>}
            </div>
        );
    }

    return (
        <div className="grid gap-2">
            <div className="relative">
                <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Nombre o correo de tu pareja"
                    className="pl-9"
                    autoComplete="off"
                    autoFocus
                />
                {loading && <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />}
            </div>
            {q.trim().length >= 2 && !loading && results.length === 0 && (
                <p className="text-muted-foreground text-sm">
                    No encontramos a nadie con ese nombre en el club. Prueba con su correo o usa «Invitar».
                </p>
            )}
            <div className="grid gap-1.5">
                {results.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        onClick={() => onChange(p)}
                        className="hover:border-club/40 flex items-center gap-3 rounded-xl border p-2.5 text-left transition"
                    >
                        <PlayerAvatar name={p.name} photo={p.photo} className="size-8" />
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{p.name}</span>
                            <span className="text-muted-foreground block text-xs">{p.category ?? 'Sin categoría'}</span>
                        </span>
                        {p.warning && <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-label={p.warning} />}
                    </button>
                ))}
            </div>
            {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
    );
}

/* ───────────────────────── Restricciones horarias ───────────────────────── */

function TimesStep({
    simple,
    until,
    days,
    value,
    onChange,
    errors,
}: {
    simple: boolean;
    until?: string | null;
    days: string[];
    value: Unavailable[];
    onChange: (v: Unavailable[]) => void;
    errors: Record<string, string | undefined>;
}) {
    const byDay = (d: string) => value.filter((u) => u.date === d);
    const toggle = (date: string, slot: (typeof SLOTS)[number]) => {
        const has = value.some((u) => u.date === date && slotOf(u) === slot.key);
        if (has) return onChange(value.filter((u) => !(u.date === date && slotOf(u) === slot.key)));
        // «Todo el día» reemplaza las franjas de ese día; una franja quita «todo el día».
        const rest = value.filter((u) => u.date !== date || (slot.key === 'all' ? false : slotOf(u) !== 'all'));
        onChange([...rest, { date, from: slot.from, to: slot.to }]);
    };
    const [exact, setExact] = useState(false);
    const firstError = Object.entries(errors).find(([k]) => k.startsWith('unavailability'))?.[1];

    if (simple) {
        return (
            <div className="grid gap-4">
                <div>
                    <h3 className="font-bold">¿Hay algún día en que NO puedan jugar?</h3>
                    <p className="text-muted-foreground text-sm">
                        Opcional. Puedes marcar AM o PM, una opción por día. Si pueden siempre, continúa sin marcar nada.
                    </p>
                </div>
                <SimpleUnavailability days={days} until={until} value={value} onChange={onChange} />
                {firstError && <p className="text-destructive text-sm">{firstError}</p>}
            </div>
        );
    }

    return (
        <div className="grid gap-4">
            <div>
                <h3 className="font-bold">¿Cuándo NO pueden jugar?</h3>
                <p className="text-muted-foreground text-sm">
                    Opcional. Marca sólo los horarios en que de verdad no pueden; el club armará la programación respetándolos en lo posible. Si
                    pueden siempre, continúa sin marcar nada.
                </p>
            </div>
            <div className="grid gap-3">
                {days.map((d) => {
                    const items = byDay(d);
                    return (
                        <div key={d} className="rounded-xl border p-3">
                            <div className="mb-2 flex items-center justify-between text-sm font-semibold capitalize">
                                {dateLabel(d, { weekday: 'long', day: 'numeric', month: 'short' })}
                                {items.length === 0 ? (
                                    <span className="text-club text-xs font-normal normal-case">Pueden jugar</span>
                                ) : (
                                    items.some((u) => slotOf(u) === 'custom') && (
                                        <span className="text-muted-foreground text-xs font-normal normal-case">+ horario exacto</span>
                                    )
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {SLOTS.map((s) => {
                                    const on = items.some((u) => slotOf(u) === s.key);
                                    return (
                                        <button
                                            key={s.key}
                                            type="button"
                                            disabled={!on && isLocked({ date: d, from: s.from, to: s.to }, until)}
                                            onClick={() => toggle(d, s)}
                                            className={cn(
                                                'rounded-full border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
                                                on ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'hover:border-rose-400/50',
                                            )}
                                            title={s.hint}
                                        >
                                            {on && '✕ '}
                                            {s.label}
                                            {s.hint && <span className="text-muted-foreground font-normal"> · {s.hint}</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
            <div>
                <button
                    type="button"
                    onClick={() => setExact(!exact)}
                    className="text-muted-foreground hover:text-foreground text-sm font-semibold underline"
                >
                    {exact ? 'Ocultar horarios exactos' : '¿Otro horario? Indica un rango exacto'}
                </button>
                {exact && (
                    <div className="mt-2">
                        <UnavailabilityEditor days={days} value={value} onChange={onChange} />
                    </div>
                )}
            </div>
            <LockNote until={until} />
            {firstError && <p className="text-destructive text-sm">{firstError}</p>}
        </div>
    );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="grid grid-cols-[110px_1fr] gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{children}</dd>
        </div>
    );
}
