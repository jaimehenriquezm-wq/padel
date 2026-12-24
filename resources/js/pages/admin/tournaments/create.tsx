import { CategorySelect, useCategoryGroups } from '@/components/padel/category-select';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { FormatPreview } from '@/components/tournament-admin/format-preview';
import { describeMixedLevels, MixedLevelsField, NO_MIXED_LEVELS } from '@/components/tournament-admin/mixed-levels';
import { InterclubFields, MultiplierField, ToggleRow, UnavailabilityLimits } from '@/components/tournament-admin/tournament-form-dialog';
import type { Options } from '@/components/tournament-admin/types';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout from '@/layouts/admin-layout';
import { clp, dateLabel, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { MixedLevels } from '@/types';
import { Link, useForm } from '@inertiajs/react';
import {
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    Check,
    ChevronDown,
    Copy,
    GitBranch,
    Handshake,
    ImagePlus,
    LayoutGrid,
    ListOrdered,
    Loader2,
    type LucideIcon,
    Plus,
    Repeat,
    Shuffle,
    Trash2,
    Trophy,
    Users,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

/* ───────────────────────── Tipos y valores por defecto ───────────────────────── */

type NumOrEmpty = number | '';

type MatchFormatDraft = {
    sets: number;
    games_per_set: NumOrEmpty;
    golden_point: boolean;
    super_tiebreak: boolean;
    tiebreak_points: number;
    americano_points: NumOrEmpty;
    mode: 'points' | 'time';
    minutes: NumOrEmpty;
};

type CategoryDraft = {
    key: string;
    name: string;
    level: string;
    gender: string;
    mixed_levels: MixedLevels;
    format: string;
    capacity: NumOrEmpty;
    price: NumOrEmpty;
    group_size: NumOrEmpty;
    qualifiers_per_group: NumOrEmpty;
    has_consolation: boolean;
    rounds: NumOrEmpty;
    match_format: MatchFormatDraft;
    tiebreakers: string[];
};

type WizardData = {
    format: string;
    name: string;
    type: string;
    description: string;
    starts_on: string;
    ends_on: string;
    registration_closes_at: string;
    venue: string;
    prizes: string;
    rules: string;
    payment_info: string;
    is_public: boolean;
    awards_ranking: boolean;
    ranking_multiplier: number;
    rival_teams: string;
    is_home: boolean | null;
    matches_per_pair: number;
    allow_unavailability: boolean;
    require_accounts: boolean;
    unavailability_mode: 'simple' | 'flexible';
    unavailability_until: string;
    cover: File | null;
    categories: CategoryDraft[];
};

interface Props {
    formats: Options;
    genders: Options;
    types: Options;
    levels: string[];
    defaults: {
        match_format: Record<string, unknown>;
        group_size: number;
        qualifiers_per_group: number;
        tiebreakers: { team: string[]; points: string[] };
    };
    tiebreaker_labels: { team: Record<string, string>; points: Record<string, string> };
}

const INDIVIDUAL = ['americano', 'mexicano'];
const POINTS = ['americano', 'mexicano', 'fixed_americano'];
const TIEBREAK_POINTS = [7, 10, 11, 15];

/** Tarjetas del paso 1: explicación simple y un ejemplo de cada tipo de evento. */
const EVENT_TYPES: { format: string; title: string; icon: LucideIcon; text: string; example: string; ideal: string }[] = [
    {
        format: 'groups_knockout',
        title: 'Torneo con grupos y llave',
        icon: LayoutGrid,
        text: 'Primero grupos pequeños donde todos juegan contra todos; los mejores de cada grupo pasan a una llave hasta la final.',
        example: 'Ej.: 12 parejas → 4 grupos de 3 → cuartos, semis y final.',
        ideal: 'Lo más común: todos juegan varios partidos.',
    },
    {
        format: 'knockout',
        title: 'Eliminación directa',
        icon: GitBranch,
        text: 'Una llave desde el primer partido: quien gana avanza y quien pierde queda fuera.',
        example: 'Ej.: 16 parejas → octavos, cuartos, semis y final.',
        ideal: 'Muchas parejas y poco tiempo.',
    },
    {
        format: 'round_robin',
        title: 'Todos contra todos / liga',
        icon: ListOrdered,
        text: 'Cada pareja juega contra todas las demás. No hay llave: gana quien termina primero en la tabla.',
        example: 'Ej.: 6 parejas → 5 partidos cada una.',
        ideal: 'Pocas parejas o una liga de varias semanas.',
    },
    {
        format: 'fixed_americano',
        title: 'Americano por parejas fijas',
        icon: Repeat,
        text: 'Juegas con tu pareja contra todas las demás, a puntos o por tiempo, y rotan de cancha cada ronda.',
        example: 'Ej.: 8 parejas, partidos de 20 minutos.',
        ideal: 'Una jornada social con tu pareja de siempre.',
    },
    {
        format: 'americano',
        title: 'Americano rotativo',
        icon: Shuffle,
        text: 'Te inscribes solo: en cada ronda cambias de compañero. Cada punto que ganas suma para ti.',
        example: 'Ej.: 12 jugadores, 7 rondas en 3 canchas.',
        ideal: 'Conocer gente y jugar mucho en una tarde.',
    },
    {
        format: 'mexicano',
        title: 'Mexicano',
        icon: Users,
        text: 'Individual como el americano, pero cada ronda se arma según la tabla para que los partidos sean parejos.',
        example: 'Ej.: 8 jugadores, el 1º y el 4º contra el 2º y el 3º.',
        ideal: 'Grupos de distintos niveles.',
    },
    {
        format: 'interclub',
        title: 'Interclub',
        icon: Handshake,
        text: 'Dos o más clubes. En cada categoría las parejas se numeran por equipo y cada una juega 2 partidos; los cruces se asignan a mano.',
        example: 'Ej.: Padelíssimo, Pádel del Sol y Club Norte; 7 parejas por categoría.',
        ideal: 'Saber quién fue, quién pagó y quién participa más en el año.',
    },
];

/** Interclub: en el asistente es un tipo de evento; por dentro sus categorías son «todos contra todos» sin cuadro. */
const INTERCLUB = 'interclub';

const EXPECTED = [
    { value: 5, label: 'Hasta 6' },
    { value: 10, label: '8 a 12' },
    { value: 20, label: '16 a 24' },
    { value: 32, label: '32 o más' },
];

/** Recomendación según las parejas esperadas (sólo orienta; el organizador elige). */
function recommended(expected: number | null): string | null {
    if (!expected) return null;
    if (expected <= 6) return 'round_robin';
    if (expected <= 24) return 'groups_knockout';
    return 'knockout';
}

function typeFor(format: string): string {
    return POINTS.includes(format) ? 'americano' : 'tournament';
}

const STEPS = ['Tipo de evento', 'Datos', 'Categorías', 'Cómo se juega', 'Revisar y publicar'];

const TOURNAMENT_FIELDS = [
    'name',
    'type',
    'description',
    'starts_on',
    'ends_on',
    'registration_closes_at',
    'venue',
    'prizes',
    'rules',
    'payment_info',
    'is_public',
    'awards_ranking',
    'ranking_multiplier',
    'rival_teams',
    'is_home',
    'matches_per_pair',
    'allow_unavailability',
    'require_accounts',
    'unavailability_mode',
    'unavailability_until',
    'cover',
];
const BASIC_CATEGORY_FIELDS = ['name', 'level', 'gender', 'mixed_levels', 'capacity', 'price'];

/** Paso al que pertenece un error de validación del servidor. */
function stepOf(key: string): number {
    if (key === 'format') return 1;
    if (TOURNAMENT_FIELDS.includes(key)) return 2;
    if (key === 'categories') return 3;
    const m = key.match(/^categories\.\d+\.([a-z_]+)/);
    if (m) return BASIC_CATEGORY_FIELDS.includes(m[1]) ? 3 : 4;
    return 5;
}

let seq = 0;
const newKey = () => `c${Date.now()}${seq++}`;

/* ───────────────────────── Página ───────────────────────── */

export default function TournamentWizard(props: Props) {
    const { formats, genders, levels, defaults } = props;
    const [step, setStep] = useState(1);
    const [expected, setExpected] = useState<number | null>(null);

    const blankCategory = (format: string, over: Partial<CategoryDraft> = {}): CategoryDraft => {
        const mf = defaults.match_format;
        return {
            key: newKey(),
            name: '',
            level: '',
            gender: 'male',
            mixed_levels: NO_MIXED_LEVELS,
            format,
            capacity: '',
            price: 0,
            group_size: defaults.group_size,
            qualifiers_per_group: defaults.qualifiers_per_group,
            has_consolation: false,
            rounds: '',
            match_format: {
                sets: Number(mf.sets ?? 3),
                games_per_set: Number(mf.games_per_set ?? 6),
                golden_point: Boolean(mf.golden_point ?? true),
                super_tiebreak: Boolean(mf.super_tiebreak ?? true),
                tiebreak_points: Number(mf.tiebreak_points ?? 11),
                americano_points: Number(mf.americano_points ?? 24),
                mode: mf.mode === 'time' ? 'time' : 'points',
                minutes: Number(mf.minutes ?? 20),
            },
            tiebreakers: [...(POINTS.includes(format) ? defaults.tiebreakers.points : defaults.tiebreakers.team)],
            ...over,
        };
    };

    const form = useForm<WizardData>({
        format: '',
        name: '',
        type: 'tournament',
        description: '',
        starts_on: todayIso(),
        ends_on: '',
        registration_closes_at: '',
        venue: '',
        prizes: '',
        rules: '',
        payment_info: '',
        is_public: true,
        awards_ranking: true,
        ranking_multiplier: 100,
        rival_teams: '',
        is_home: null,
        matches_per_pair: 2,
        allow_unavailability: true,
        require_accounts: true,
        unavailability_mode: 'simple',
        unavailability_until: '',
        cover: null,
        categories: [],
    });
    const { data, setData, errors, processing } = form;
    const err = errors as Record<string, string | undefined>;

    const coverPreview = useObjectUrl(data.cover);

    const pickFormat = (picked: string) => {
        const interclub = picked === INTERCLUB;
        const format = interclub ? 'round_robin' : picked;
        setData((d) => ({
            ...d,
            format,
            type: interclub ? INTERCLUB : typeFor(format),
            // Un interclub no suma ranking del club; si se vuelve a un torneo, se reactiva.
            awards_ranking: interclub ? false : d.type === INTERCLUB ? true : d.awards_ranking,
            // Las categorías ya agregadas toman el nuevo formato (se puede cambiar por categoría en el paso 4).
            categories: d.categories.map((c) => ({
                ...blankCategory(format),
                key: c.key,
                name: c.name,
                level: c.level,
                gender: c.gender,
                mixed_levels: c.mixed_levels,
                capacity: c.capacity,
                price: c.price,
            })),
        }));
    };

    const payload = (d: WizardData) => ({
        ...d,
        cover: d.cover ?? undefined,
        categories: d.categories.map((c) => ({
            ...omitKey(c),
            level: c.gender === 'mixed' ? '' : c.level,
            rounds: c.rounds === '' ? null : c.rounds,
            // Con el orden por defecto no se guarda nada: así la categoría sigue los valores por defecto del formato.
            tiebreakers:
                c.tiebreakers.join() === (POINTS.includes(c.format) ? defaults.tiebreakers.points : defaults.tiebreakers.team).join()
                    ? []
                    : c.tiebreakers,
            match_format: POINTS.includes(c.format)
                ? { americano_points: c.match_format.americano_points, mode: c.match_format.mode, minutes: c.match_format.minutes }
                : {
                      sets: c.match_format.sets,
                      games_per_set: c.match_format.games_per_set,
                      golden_point: c.match_format.golden_point,
                      super_tiebreak: c.match_format.super_tiebreak,
                      tiebreak_points: c.match_format.tiebreak_points,
                  },
        })),
    });

    const goToFirstError = (errs: Record<string, string>) => {
        const steps = Object.keys(errs).map(stepOf);
        if (steps.length) setStep(Math.min(...steps));
    };

    const next = () => {
        form.transform((d) => ({ ...payload(d), step, validate_only: true }));
        form.post(route('admin.tournaments.wizard'), {
            preserveState: true,
            preserveScroll: true,
            forceFormData: !!data.cover,
            onSuccess: () => {
                form.clearErrors();
                // El interclub no tiene «Cómo se juega»: el cuadro lo arma el club organizador.
                setStep((s) => Math.min(STEPS.length, s === 3 && data.type === INTERCLUB ? 5 : s + 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
            },
            onError: goToFirstError,
        });
    };

    const submit = (publish: boolean) => {
        form.transform((d) => ({ ...payload(d), step: STEPS.length, publish }));
        form.post(route('admin.tournaments.wizard'), { forceFormData: !!data.cover, onError: goToFirstError });
    };

    const back = () => {
        form.clearErrors();
        setStep((s) => Math.max(1, s === 5 && data.type === INTERCLUB ? 3 : s - 1));
    };

    // Paso 3 sin categorías: se agrega una para empezar.
    useEffect(() => {
        if (step === 3 && data.categories.length === 0 && data.format) setData('categories', [blankCategory(data.format)]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step]);

    const setCategory = (i: number, patch: Partial<CategoryDraft>) =>
        setData(
            'categories',
            data.categories.map((c, k) => (k === i ? { ...c, ...patch } : c)),
        );

    return (
        <AdminLayout title="Nuevo torneo">
            <Link
                href={route('admin.tournaments.index')}
                className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1.5 text-sm font-semibold"
            >
                <ArrowLeft className="size-4" /> Torneos
            </Link>
            <PageHeader
                eyebrow={`Paso ${step} de ${STEPS.length}`}
                title="Nuevo torneo"
                description="Te guiamos paso a paso. Puedes volver atrás cuando quieras sin perder lo que escribiste."
            />

            <Stepper step={step} onGo={(s) => s < step && (form.clearErrors(), setStep(s))} />

            <div className="mt-6">
                {step === 1 && (
                    <StepType
                        value={data.type === INTERCLUB ? INTERCLUB : data.format}
                        expected={expected}
                        onExpected={setExpected}
                        onPick={pickFormat}
                        error={err.format}
                    />
                )}
                {step === 2 && <StepData data={data} setData={setData} errors={err} types={props.types} coverPreview={coverPreview} />}
                {step === 3 && (
                    <StepCategories
                        categories={data.categories}
                        levels={levels}
                        genders={genders}
                        errors={err}
                        onChange={setCategory}
                        onAdd={(over) => setData('categories', [...data.categories, blankCategory(data.format, over)])}
                        onRemove={(i) =>
                            setData(
                                'categories',
                                data.categories.filter((_, k) => k !== i),
                            )
                        }
                    />
                )}
                {step === 4 && (
                    <StepRules
                        categories={data.categories}
                        formats={formats}
                        errors={err}
                        labels={props.tiebreaker_labels}
                        defaults={defaults}
                        onChange={setCategory}
                        onCopyToAll={(i) => {
                            const src = data.categories[i];
                            setData(
                                'categories',
                                data.categories.map((c) => ({
                                    ...src,
                                    key: c.key,
                                    name: c.name,
                                    level: c.level,
                                    gender: c.gender,
                                    capacity: c.capacity,
                                    price: c.price,
                                })),
                            );
                        }}
                    />
                )}
                {step === 5 && <StepReview data={data} formats={formats} genders={genders} coverPreview={coverPreview} onEdit={setStep} />}
            </div>

            {err.step && <p className="text-destructive mt-4 text-sm">{err.step}</p>}

            {/* Navegación */}
            <div className="bg-background/95 sticky bottom-0 z-10 -mx-4 mt-8 flex items-center justify-between gap-3 border-t px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                <Button type="button" variant="outline" onClick={back} disabled={step === 1 || processing}>
                    <ArrowLeft /> Atrás
                </Button>
                {step < STEPS.length ? (
                    <Button type="button" size="lg" onClick={next} disabled={processing || (step === 1 && !data.format)}>
                        {processing && <Loader2 className="animate-spin" />}
                        Continuar <ArrowRight />
                    </Button>
                ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => submit(false)} disabled={processing}>
                            Guardar como borrador
                        </Button>
                        <Button type="button" size="lg" onClick={() => submit(true)} disabled={processing}>
                            {processing ? <Loader2 className="animate-spin" /> : <Check />}
                            Abrir inscripciones
                        </Button>
                    </div>
                )}
            </div>
        </AdminLayout>
    );
}

/* ───────────────────────── Pasos ───────────────────────── */

function Stepper({ step, onGo }: { step: number; onGo: (s: number) => void }) {
    return (
        <ol className="scrollbar-none -mx-4 mt-5 flex gap-2 overflow-x-auto px-4">
            {STEPS.map((label, i) => {
                const n = i + 1;
                const done = n < step;
                const on = n === step;
                return (
                    <li key={label} className="shrink-0">
                        <button
                            type="button"
                            onClick={() => onGo(n)}
                            disabled={!done}
                            className={cn(
                                'flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition',
                                on && 'border-primary bg-primary text-primary-foreground',
                                done && 'hover:border-primary/50 bg-card',
                                !on && !done && 'text-muted-foreground',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex size-5 items-center justify-center rounded-full text-[11px]',
                                    on ? 'bg-primary-foreground text-primary' : done ? 'bg-primary text-primary-foreground' : 'bg-muted',
                                )}
                            >
                                {done ? <Check className="size-3" /> : n}
                            </span>
                            {label}
                        </button>
                    </li>
                );
            })}
        </ol>
    );
}

function StepType({
    value,
    expected,
    onExpected,
    onPick,
    error,
}: {
    value: string;
    expected: number | null;
    onExpected: (n: number | null) => void;
    onPick: (f: string) => void;
    error?: string;
}) {
    const rec = recommended(expected);
    return (
        <div className="space-y-6">
            <div className="bg-card rounded-2xl border p-4">
                <div className="text-sm font-semibold">¿Cuántas parejas esperas, más o menos?</div>
                <p className="text-muted-foreground text-xs">Te recomendamos un formato. Igual puedes elegir el que quieras.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                    {EXPECTED.map((e) => (
                        <button
                            key={e.value}
                            type="button"
                            onClick={() => onExpected(expected === e.value ? null : e.value)}
                            className={cn(
                                'rounded-full border px-4 py-1.5 text-sm font-semibold transition',
                                expected === e.value ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/40',
                            )}
                        >
                            {e.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {EVENT_TYPES.map((t) => {
                    const on = value === t.format;
                    const Icon = t.icon;
                    return (
                        <button
                            key={t.format}
                            type="button"
                            onClick={() => onPick(t.format)}
                            className={cn(
                                'bg-card relative flex flex-col gap-2 rounded-2xl border p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md',
                                on ? 'border-primary ring-primary/30 ring-2' : 'hover:border-primary/40',
                            )}
                        >
                            {rec === t.format && (
                                <span className="bg-ball text-ball-foreground absolute top-3 right-3 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase">
                                    Recomendado
                                </span>
                            )}
                            <span
                                className={cn(
                                    'flex size-10 items-center justify-center rounded-xl',
                                    on ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
                                )}
                            >
                                <Icon className="size-5" />
                            </span>
                            <span className="font-display text-lg leading-tight font-bold">{t.title}</span>
                            <span className="text-muted-foreground text-sm">{t.text}</span>
                            <span className="bg-muted/60 rounded-lg px-2.5 py-1.5 text-xs">{t.example}</span>
                            <span className="text-club text-xs font-semibold">{t.ideal}</span>
                        </button>
                    );
                })}
            </div>
            {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
    );
}

function StepData({
    data,
    setData,
    errors,
    types,
    coverPreview,
}: {
    data: WizardData;
    setData: ReturnType<typeof useForm<WizardData>>['setData'];
    errors: Record<string, string | undefined>;
    types: Options;
    coverPreview: string | null;
}) {
    const advancedHasError = ['type', 'rules', 'is_public'].some((k) => errors[k]);
    return (
        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
            <div className="bg-card grid gap-4 rounded-2xl border p-5">
                <Field label="Nombre del torneo" error={errors.name}>
                    <Input value={data.name} onChange={(e) => setData('name', e.target.value)} placeholder="Ej.: Torneo de Verano" autoFocus />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Comienza" error={errors.starts_on}>
                        <Input type="date" value={data.starts_on} onChange={(e) => setData('starts_on', e.target.value)} />
                    </Field>
                    <Field label="Termina" error={errors.ends_on} hint="Déjalo vacío si dura un día.">
                        <Input type="date" value={data.ends_on} min={data.starts_on} onChange={(e) => setData('ends_on', e.target.value)} />
                    </Field>
                    <Field label="Lugar" error={errors.venue} hint="Opcional. Ej.: el club, o la dirección si se juega en otro lado.">
                        <Input value={data.venue} onChange={(e) => setData('venue', e.target.value)} placeholder="Ej.: Av. Las Condes 1234" />
                    </Field>
                    <Field label="Cierre de inscripciones" error={errors.registration_closes_at} hint="Vacío: hasta que sortees.">
                        <Input
                            type="datetime-local"
                            value={data.registration_closes_at}
                            onChange={(e) => setData('registration_closes_at', e.target.value)}
                        />
                    </Field>
                </div>
                <Field label="Descripción" error={errors.description}>
                    <Textarea
                        rows={3}
                        value={data.description}
                        onChange={(e) => setData('description', e.target.value)}
                        placeholder="Lo que verán los jugadores en la página del torneo."
                    />
                </Field>
                {data.type === INTERCLUB && (
                    <InterclubFields
                        rival={data.rival_teams}
                        isHome={data.is_home}
                        onRival={(v) => setData('rival_teams', v)}
                        onHome={(v) => setData('is_home', v)}
                        perPair={data.matches_per_pair}
                        onPerPair={(v) => setData('matches_per_pair', v)}
                        errors={errors}
                    />
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Premios" error={errors.prizes}>
                        <Textarea
                            rows={2}
                            value={data.prizes}
                            onChange={(e) => setData('prizes', e.target.value)}
                            placeholder="Ej.: Paletas para los campeones"
                        />
                    </Field>
                    <Field label="¿Cómo se paga la inscripción?" error={errors.payment_info} hint="Lo verá el jugador al inscribirse.">
                        <Textarea
                            rows={2}
                            value={data.payment_info}
                            onChange={(e) => setData('payment_info', e.target.value)}
                            placeholder="Ej.: En el club antes del primer partido, o transferencia a…"
                        />
                    </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <ToggleRow
                        label="Suma puntos al ranking"
                        hint="Se asignan al finalizar el torneo."
                        checked={data.awards_ranking}
                        onChange={(v) => setData('awards_ranking', v)}
                    />
                    {data.awards_ranking && (
                        <MultiplierField
                            value={data.ranking_multiplier}
                            onChange={(v) => setData('ranking_multiplier', v)}
                            error={errors.ranking_multiplier}
                        />
                    )}
                    <ToggleRow
                        label="Pueden indicar cuándo NO pueden jugar"
                        hint="Al inscribirse, cada pareja marca sus horarios imposibles."
                        checked={data.allow_unavailability}
                        onChange={(v) => setData('allow_unavailability', v)}
                    />
                </div>
                {data.type !== INTERCLUB && (
                    <ToggleRow
                        label="Solo jugadores registrados"
                        hint="Los dos integrantes deben tener su cuenta en la plataforma para inscribirse en línea."
                        checked={data.require_accounts}
                        onChange={(v) => setData('require_accounts', v)}
                    />
                )}
                {data.allow_unavailability && data.type !== INTERCLUB && (
                    <UnavailabilityLimits
                        mode={data.unavailability_mode}
                        until={data.unavailability_until}
                        startsOn={data.starts_on}
                        endsOn={data.ends_on}
                        onMode={(v) => setData('unavailability_mode', v)}
                        onUntil={(v) => setData('unavailability_until', v)}
                        error={errors.unavailability_until}
                    />
                )}

                <Collapsible defaultOpen={advancedHasError}>
                    <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-sm font-semibold">
                        Opciones avanzadas
                        <ChevronDown className="size-4 transition group-data-[state=open]:rotate-180" />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <div className="mt-3 grid gap-4">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Field label="Tipo" error={errors.type} hint="Cómo aparece en la cartelera.">
                                    <NativeSelect value={data.type} onChange={(e) => setData('type', e.target.value)}>
                                        {Object.entries(types).map(([v, l]) => (
                                            <option key={v} value={v}>
                                                {l}
                                            </option>
                                        ))}
                                    </NativeSelect>
                                </Field>
                                <ToggleRow
                                    label="Visible en el sitio del club"
                                    hint="Aparece en la cartelera pública."
                                    checked={data.is_public}
                                    onChange={(v) => setData('is_public', v)}
                                />
                            </div>
                            <Field label="Reglamento" error={errors.rules}>
                                <Textarea
                                    rows={3}
                                    value={data.rules}
                                    onChange={(e) => setData('rules', e.target.value)}
                                    placeholder="Puntualidad, W.O., pelotas…"
                                />
                            </Field>
                        </div>
                    </CollapsibleContent>
                </Collapsible>
            </div>

            <div className="grid content-start gap-2">
                <div className="text-[13px] font-medium">Flyer</div>
                <label className="bg-card hover:border-primary/50 relative flex aspect-[4/5] cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed text-center">
                    {coverPreview ? (
                        <img src={coverPreview} alt="" className="absolute inset-0 size-full object-cover" />
                    ) : (
                        <>
                            <ImagePlus className="text-muted-foreground size-8" />
                            <span className="text-muted-foreground px-4 text-xs">Opcional. JPG o PNG de hasta 4 MB.</span>
                        </>
                    )}
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => setData('cover', e.target.files?.[0] ?? null)} />
                </label>
                {data.cover && (
                    <button
                        type="button"
                        onClick={() => setData('cover', null)}
                        className="text-muted-foreground hover:text-destructive inline-flex items-center gap-1 text-xs font-semibold"
                    >
                        <X className="size-3.5" /> Quitar flyer
                    </button>
                )}
                {errors.cover && <p className="text-destructive text-sm">{errors.cover}</p>}
            </div>
        </div>
    );
}

function StepCategories({
    categories,
    levels,
    genders,
    errors,
    onChange,
    onAdd,
    onRemove,
}: {
    categories: CategoryDraft[];
    levels: string[];
    genders: Options;
    errors: Record<string, string | undefined>;
    onChange: (i: number, patch: Partial<CategoryDraft>) => void;
    onAdd: (over?: Partial<CategoryDraft>) => void;
    onRemove: (i: number) => void;
}) {
    const groups = useCategoryGroups();
    // Atajos según las escalas del club: con escalas por rama («Varones: 1ª…6ª», «Damas: Damas A…D») una por categoría;
    // con la escala única por defecto, las más comunes de cada rama.
    const presets = useMemo(() => {
        const byGender = groups.filter((g) => g.gender !== 'any');
        const fromScales = byGender.length
            ? byGender.flatMap((g) => g.levels.map((l) => ({ label: /^\d/.test(l) ? `${l} ${g.name}` : l, name: l, level: l, gender: g.gender })))
            : [
                  ...['3ª', '4ª', '5ª', '6ª']
                      .filter((l) => levels.includes(l))
                      .map((l) => ({ label: `${l} Varones`, name: l, level: l, gender: 'male' })),
                  ...['4ª', '5ª', '6ª'].filter((l) => levels.includes(l)).map((l) => ({ label: `${l} Damas`, name: l, level: l, gender: 'female' })),
              ];
        return [
            ...fromScales,
            { label: 'Mixto', name: 'Mixto', level: '', gender: 'mixed' },
            { label: 'Libre', name: 'Libre', level: '', gender: 'open' },
        ];
    }, [groups, levels]);
    const has = (p: { name: string; gender: string }) => categories.some((c) => c.name === p.name && c.gender === p.gender);

    return (
        <div className="space-y-4">
            <div className="bg-card rounded-2xl border p-4">
                <div className="text-sm font-semibold">Agregar rápido</div>
                <p className="text-muted-foreground text-xs">Toca para sumar una categoría. Después ajustas cupos y valor.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                    {presets.map((p) => (
                        <button
                            key={p.label}
                            type="button"
                            disabled={has(p)}
                            onClick={() => {
                                // Si hay una categoría todavía sin nombre, el atajo la completa en vez de sumar otra.
                                const empty = categories.findIndex((c) => !c.name.trim());
                                if (empty >= 0) onChange(empty, { name: p.name, level: p.level, gender: p.gender });
                                else onAdd({ name: p.name, level: p.level, gender: p.gender });
                            }}
                            className="hover:border-primary/50 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-semibold transition disabled:opacity-40"
                        >
                            <Plus className="size-3.5" /> {p.label}
                        </button>
                    ))}
                </div>
            </div>

            {errors.categories && <p className="text-destructive text-sm">{errors.categories}</p>}

            {categories.map((c, i) => {
                const individual = INDIVIDUAL.includes(c.format);
                const e = (k: string) => errors[`categories.${i}.${k}`];
                return (
                    <div key={c.key} className="bg-card rounded-2xl border p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <div className="font-display font-bold">
                                Categoría {i + 1}
                                {c.name && <span className="text-muted-foreground font-sans font-normal"> · {c.name}</span>}
                            </div>
                            {categories.length > 1 && (
                                <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(i)} className="text-muted-foreground">
                                    <Trash2 /> Quitar
                                </Button>
                            )}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                            <Field label="Nombre" error={e('name')} className="lg:col-span-2">
                                <Input
                                    value={c.name}
                                    onChange={(ev) => onChange(i, { name: ev.target.value })}
                                    placeholder="Ej.: 4ª, Damas C, Open"
                                />
                            </Field>
                            {c.gender !== 'mixed' && (
                                <Field label="Nivel" error={e('level')} hint="Quién puede jugarla.">
                                    <CategorySelect
                                        value={c.level}
                                        onChange={(v) => onChange(i, { level: v })}
                                        emptyLabel="Sin restricción"
                                        gender={c.gender === 'male' || c.gender === 'female' ? c.gender : null}
                                    />
                                </Field>
                            )}
                            <Field label="Rama" error={e('gender')}>
                                <NativeSelect value={c.gender} onChange={(ev) => onChange(i, { gender: ev.target.value })}>
                                    {Object.entries(genders).map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                            {c.gender === 'mixed' && (
                                <MixedLevelsField
                                    className="sm:col-span-2 lg:col-span-5"
                                    value={c.mixed_levels}
                                    onChange={(v) => onChange(i, { mixed_levels: v })}
                                    error={e('mixed_levels')}
                                />
                            )}
                            <Field
                                label={individual ? 'Cupo máximo (opcional)' : 'Cupo de parejas (opcional)'}
                                error={e('capacity')}
                                hint={'Déjalo vacío si no hay tope: se inscriben todas y el sorteo arma los grupos con las que haya.'}
                            >
                                <Input
                                    type="number"
                                    min={2}
                                    max={256}
                                    placeholder="Sin límite"
                                    value={c.capacity}
                                    onChange={(ev) => onChange(i, { capacity: ev.target.value === '' ? '' : parseInt(ev.target.value, 10) })}
                                />
                            </Field>
                            <Field label={individual ? 'Valor por jugador' : 'Valor por pareja'} error={e('price')} className="lg:col-span-2">
                                <MoneyInput value={c.price} onChange={(v) => onChange(i, { price: v })} />
                            </Field>
                        </div>
                    </div>
                );
            })}

            <Button type="button" variant="outline" onClick={() => onAdd()}>
                <Plus /> Otra categoría
            </Button>
        </div>
    );
}

function StepRules({
    categories,
    formats,
    errors,
    labels,
    defaults,
    onChange,
    onCopyToAll,
}: {
    categories: CategoryDraft[];
    formats: Options;
    errors: Record<string, string | undefined>;
    labels: Props['tiebreaker_labels'];
    defaults: Props['defaults'];
    onChange: (i: number, patch: Partial<CategoryDraft>) => void;
    onCopyToAll: (i: number) => void;
}) {
    const [open, setOpen] = useState(0);
    return (
        <div className="space-y-3">
            {categories.map((c, i) => (
                <div key={c.key} className="bg-card overflow-hidden rounded-2xl border">
                    <button
                        type="button"
                        onClick={() => setOpen(open === i ? -1 : i)}
                        className="flex w-full items-center justify-between gap-2 p-4 text-left"
                    >
                        <span>
                            <span className="font-display block font-bold">{c.name || `Categoría ${i + 1}`}</span>
                            <span className="text-muted-foreground text-xs">{formats[c.format]}</span>
                        </span>
                        <span className="flex items-center gap-2">
                            {Object.keys(errors).some((k) => k.startsWith(`categories.${i}.`)) && (
                                <span className="text-destructive text-xs font-semibold">Revisa esta categoría</span>
                            )}
                            <ChevronDown className={cn('text-muted-foreground size-5 transition', open === i && 'rotate-180')} />
                        </span>
                    </button>
                    {open === i && (
                        <div className="border-t p-4">
                            <RulesEditor
                                c={c}
                                index={i}
                                formats={formats}
                                errors={errors}
                                labels={labels}
                                defaults={defaults}
                                onChange={(patch) => onChange(i, patch)}
                            />
                            {categories.length > 1 && (
                                <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => onCopyToAll(i)}>
                                    <Copy /> Usar estas reglas en todas las categorías
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

function RulesEditor({
    c,
    index,
    formats,
    errors,
    labels,
    defaults,
    onChange,
}: {
    c: CategoryDraft;
    index: number;
    formats: Options;
    errors: Record<string, string | undefined>;
    labels: Props['tiebreaker_labels'];
    defaults: Props['defaults'];
    onChange: (patch: Partial<CategoryDraft>) => void;
}) {
    const fmt = c.format;
    const individual = INDIVIDUAL.includes(fmt);
    const points = POINTS.includes(fmt);
    const e = (k: string) => errors[`categories.${index}.${k}`];
    const setMf = (patch: Partial<MatchFormatDraft>) => onChange({ match_format: { ...c.match_format, ...patch } });
    const int = (v: string): NumOrEmpty => (v === '' ? '' : parseInt(v, 10));
    const names = points ? labels.points : labels.team;
    const available = Object.keys(names).filter((k) => !c.tiebreakers.includes(k) && !(individual && k === 'head_to_head'));
    const move = (k: number, d: number) => {
        const list = [...c.tiebreakers];
        const [it] = list.splice(k, 1);
        list.splice(k + d, 0, it);
        onChange({ tiebreakers: list });
    };
    const advancedHasError = ['games_per_set', 'rounds', 'tiebreakers', 'has_consolation'].some((k) =>
        Object.keys(errors).some((x) => x.startsWith(`categories.${index}.${k}`) || x.startsWith(`categories.${index}.match_format.games`)),
    );

    return (
        <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,420px)]">
            <div className="grid content-start gap-4">
                <Field label="Formato" error={e('format')}>
                    <NativeSelect
                        value={fmt}
                        onChange={(ev) => {
                            const f = ev.target.value;
                            onChange({
                                format: f,
                                tiebreakers: [...(POINTS.includes(f) ? defaults.tiebreakers.points : defaults.tiebreakers.team)],
                            });
                        }}
                    >
                        {Object.entries(formats).map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>

                {fmt === 'groups_knockout' && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                            label="Parejas por grupo"
                            error={e('group_size')}
                            hint="Grupos de 3; si no cuadra, algunos quedan de 4 (todos contra todos)."
                        >
                            <Input
                                type="number"
                                min={3}
                                max={6}
                                value={c.group_size}
                                onChange={(ev) => onChange({ group_size: int(ev.target.value) })}
                            />
                        </Field>
                        <Field label="Clasifican por grupo" error={e('qualifiers_per_group')} hint="Pasan a la llave final.">
                            <Input
                                type="number"
                                min={1}
                                max={4}
                                value={c.qualifiers_per_group}
                                onChange={(ev) => onChange({ qualifiers_per_group: int(ev.target.value) })}
                            />
                        </Field>
                    </div>
                )}

                {points ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Los partidos se juegan" error={e('match_format.mode')}>
                            <Segmented
                                value={c.match_format.mode}
                                options={[
                                    { value: 'time', label: 'Por tiempo' },
                                    { value: 'points', label: 'A puntos' },
                                ]}
                                onChange={(v) => setMf({ mode: v as 'points' | 'time' })}
                            />
                        </Field>
                        {c.match_format.mode === 'time' ? (
                            <Field label="Minutos por ronda" error={e('match_format.minutes')}>
                                <Input
                                    type="number"
                                    min={5}
                                    max={90}
                                    value={c.match_format.minutes}
                                    onChange={(ev) => setMf({ minutes: int(ev.target.value) })}
                                />
                            </Field>
                        ) : (
                            <Field label="Puntos por partido" error={e('match_format.americano_points')}>
                                <Input
                                    type="number"
                                    min={8}
                                    max={64}
                                    value={c.match_format.americano_points}
                                    onChange={(ev) => setMf({ americano_points: int(ev.target.value) })}
                                />
                            </Field>
                        )}
                    </div>
                ) : (
                    <>
                        <Field label="Sets" error={e('match_format.sets')}>
                            <Segmented
                                value={String(c.match_format.sets)}
                                options={[
                                    { value: '3', label: 'Al mejor de 3' },
                                    { value: '1', label: 'Un set' },
                                ]}
                                onChange={(v) => setMf({ sets: parseInt(v, 10) })}
                            />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {c.match_format.sets === 3 && (
                                <ToggleRow
                                    label="Súper tie-break"
                                    hint={`Si van 1-1, el tercer set es a ${c.match_format.tiebreak_points} puntos.`}
                                    checked={c.match_format.super_tiebreak}
                                    onChange={(v) => setMf({ super_tiebreak: v })}
                                />
                            )}
                            <ToggleRow
                                label="Punto de oro"
                                hint="En 40-40 se define en un punto."
                                checked={c.match_format.golden_point}
                                onChange={(v) => setMf({ golden_point: v })}
                            />
                        </div>
                        {c.match_format.sets === 3 && c.match_format.super_tiebreak && (
                            <Field
                                label="Súper tie-break a"
                                hint="Puntos para ganar el tercer set (con 2 de diferencia)."
                                error={e('match_format.tiebreak_points')}
                            >
                                <Segmented
                                    value={String(c.match_format.tiebreak_points)}
                                    options={TIEBREAK_POINTS.map((n) => ({ value: String(n), label: `${n} puntos` }))}
                                    onChange={(v) => setMf({ tiebreak_points: parseInt(v, 10) })}
                                />
                            </Field>
                        )}
                    </>
                )}

                <Collapsible defaultOpen={advancedHasError}>
                    <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-sm font-semibold">
                        Opciones avanzadas
                        <ChevronDown className="size-4 transition group-data-[state=open]:rotate-180" />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <div className="mt-3 grid gap-4">
                            <div className="grid gap-4 sm:grid-cols-2">
                                {!points && (
                                    <Field label="Games por set" error={e('match_format.games_per_set')}>
                                        <Input
                                            type="number"
                                            min={3}
                                            max={9}
                                            value={c.match_format.games_per_set}
                                            onChange={(ev) => setMf({ games_per_set: int(ev.target.value) })}
                                        />
                                    </Field>
                                )}
                                {individual && (
                                    <Field label="Rondas" error={e('rounds')} hint="Vacío: se calcula solo.">
                                        <Input
                                            type="number"
                                            min={1}
                                            max={20}
                                            value={c.rounds}
                                            onChange={(ev) => onChange({ rounds: int(ev.target.value) })}
                                        />
                                    </Field>
                                )}
                                {(fmt === 'groups_knockout' || fmt === 'knockout') && (
                                    <ToggleRow
                                        label="Cuadro de consolación"
                                        hint="Quienes pierden su primer partido de la llave siguen jugando."
                                        checked={c.has_consolation}
                                        onChange={(v) => onChange({ has_consolation: v })}
                                    />
                                )}
                            </div>
                            {fmt !== 'knockout' && (
                                <div>
                                    <div className="text-[13px] font-medium">Desempates de la tabla, en orden</div>
                                    <p className="text-muted-foreground mb-2 text-xs">
                                        Si dos {individual ? 'jugadores' : 'parejas'} empatan, se mira el primero; si siguen empatados, el siguiente.
                                    </p>
                                    <ol className="grid gap-1.5">
                                        {c.tiebreakers.map((k, n) => (
                                            <li key={k} className="bg-muted/40 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
                                                <span className="text-muted-foreground tabular w-4 text-xs">{n + 1}</span>
                                                <span className="flex-1">{names[k] ?? k}</span>
                                                <IconBtn label="Subir" disabled={n === 0} onClick={() => move(n, -1)} icon={ArrowUp} />
                                                <IconBtn
                                                    label="Bajar"
                                                    disabled={n === c.tiebreakers.length - 1}
                                                    onClick={() => move(n, 1)}
                                                    icon={ArrowDown}
                                                />
                                                <IconBtn
                                                    label="Quitar"
                                                    disabled={c.tiebreakers.length <= 1}
                                                    onClick={() => onChange({ tiebreakers: c.tiebreakers.filter((x) => x !== k) })}
                                                    icon={X}
                                                />
                                            </li>
                                        ))}
                                    </ol>
                                    {available.length > 0 && (
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {available.map((k) => (
                                                <button
                                                    key={k}
                                                    type="button"
                                                    onClick={() => onChange({ tiebreakers: [...c.tiebreakers, k] })}
                                                    className="hover:border-primary/50 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold"
                                                >
                                                    <Plus className="size-3" /> {names[k]}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {e('tiebreakers') && <p className="text-destructive mt-1 text-sm">{e('tiebreakers')}</p>}
                                </div>
                            )}
                        </div>
                    </CollapsibleContent>
                </Collapsible>
            </div>

            <FormatPreview category={{ ...c, match_format: { ...c.match_format } }} className="self-start lg:sticky lg:top-20" />
        </div>
    );
}

function StepReview({
    data,
    formats,
    genders,
    coverPreview,
    onEdit,
}: {
    data: WizardData;
    formats: Options;
    genders: Options;
    coverPreview: string | null;
    onEdit: (step: number) => void;
}) {
    const fmtDate = (iso: string) => dateLabel(iso, { weekday: 'long', day: 'numeric', month: 'long' });
    return (
        <div className="space-y-5">
            <section className="bg-card overflow-hidden rounded-2xl border">
                <div className="bg-court-pattern relative px-5 py-5 text-white">
                    {coverPreview && <img src={coverPreview} alt="" className="absolute inset-0 size-full object-cover opacity-30" />}
                    <div className="relative">
                        <div className="text-xs font-semibold tracking-wider text-white/70 uppercase">Así lo verán los jugadores</div>
                        <h2 className="font-display mt-1 text-2xl font-extrabold">{data.name || 'Sin nombre'}</h2>
                        <div className="mt-1 text-sm text-white/80">
                            {fmtDate(data.starts_on)}
                            {data.ends_on && data.ends_on !== data.starts_on && ` al ${fmtDate(data.ends_on)}`}
                            {data.venue && ` · ${data.venue}`}
                        </div>
                    </div>
                </div>
                <dl className="grid gap-x-6 gap-y-3 p-5 text-sm sm:grid-cols-2">
                    <Item label="Inscripciones hasta">
                        {data.registration_closes_at
                            ? dateLabel(data.registration_closes_at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
                            : 'Hasta el sorteo de cada categoría'}
                    </Item>
                    <Item label="Ranking">{data.awards_ranking ? 'Suma puntos al ranking' : 'No suma puntos'}</Item>
                    <Item label="Restricciones horarias">
                        {!data.allow_unavailability
                            ? 'No se piden'
                            : (data.unavailability_mode === 'simple'
                                  ? 'Solo «no puedo AM» o «no puedo PM»'
                                  : 'Las parejas pueden indicar cualquier horario') +
                              (data.unavailability_until
                                  ? `, hasta el ${dateLabel(data.unavailability_until, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`
                                  : '')}
                    </Item>
                    <Item label="Visible">{data.is_public ? 'En el sitio del club' : 'Oculto (sólo con el enlace del personal)'}</Item>
                    {data.prizes && <Item label="Premios">{data.prizes}</Item>}
                    {data.payment_info && <Item label="Pago">{data.payment_info}</Item>}
                </dl>
                <div className="border-t px-5 py-2.5">
                    <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(2)}>
                        Cambiar datos
                    </Button>
                </div>
            </section>

            <section className="space-y-3">
                <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-bold">
                        <Trophy className="text-club size-4" /> {data.categories.length} {data.categories.length === 1 ? 'categoría' : 'categorías'}
                    </h3>
                    <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(3)}>
                        Cambiar categorías
                    </Button>
                </div>
                {data.categories.map((c) => {
                    const individual = INDIVIDUAL.includes(c.format);
                    return (
                        <div key={c.key} className="bg-card rounded-2xl border p-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="font-display text-lg font-bold">
                                    {c.name} <span className="text-muted-foreground font-sans text-sm font-normal">· {genders[c.gender]}</span>
                                </div>
                                <div className="text-muted-foreground text-sm">
                                    {data.type === INTERCLUB
                                        ? `Interclub: cada pareja juega ${data.matches_per_pair} partidos, cruces a mano`
                                        : formats[c.format]}{' '}
                                    · {c.capacity ? `hasta ${c.capacity} ${individual ? 'jugadores' : 'parejas'}` : 'sin límite de cupos'} ·{' '}
                                    {c.price ? `${clp(Number(c.price))} ${individual ? 'por jugador' : 'por pareja'}` : 'Gratis'}
                                </div>
                            </div>
                            {c.gender === 'mixed' && describeMixedLevels(c.mixed_levels) && (
                                <div className="text-muted-foreground mt-1 text-sm">{describeMixedLevels(c.mixed_levels)}</div>
                            )}
                            {data.type !== INTERCLUB && <FormatPreview category={c} className="mt-3" />}
                        </div>
                    );
                })}
            </section>
        </div>
    );
}

/* ───────────────────────── Piezas ───────────────────────── */

function Item({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{label}</dt>
            <dd className="mt-0.5 whitespace-pre-line">{children}</dd>
        </div>
    );
}

function Segmented({ value, options, onChange }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
    return (
        <div
            className="bg-background ring-input grid h-10 gap-1 rounded-md p-1 ring-1"
            style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
        >
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    onClick={() => onChange(o.value)}
                    className={cn(
                        'rounded text-sm font-semibold transition',
                        value === o.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

function IconBtn({ label, icon: Icon, onClick, disabled }: { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean }) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={onClick}
            className="text-muted-foreground hover:bg-background hover:text-foreground flex size-7 items-center justify-center rounded-md disabled:opacity-30"
        >
            <Icon className="size-3.5" />
        </button>
    );
}

function useObjectUrl(file: File | null): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!file) {
            setUrl(null);
            return;
        }
        const u = URL.createObjectURL(file);
        setUrl(u);
        return () => URL.revokeObjectURL(u);
    }, [file]);
    return url;
}

function omitKey(c: CategoryDraft): Omit<CategoryDraft, 'key'> {
    const copy: Partial<CategoryDraft> = { ...c };
    delete copy.key;
    return copy as Omit<CategoryDraft, 'key'>;
}
