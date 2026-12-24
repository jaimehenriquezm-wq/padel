import { CategorySelect, useCategoryGroups } from '@/components/padel/category-select';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { MixedLevels, Tournament } from '@/types';
import { useForm } from '@inertiajs/react';
import { ArrowDown, ArrowUp, Loader2, Plus, X } from 'lucide-react';
import { FormatPreview } from './format-preview';
import { initialMixedLevels, MixedLevelsField, NO_MIXED_LEVELS } from './mixed-levels';
import { ToggleRow } from './tournament-form-dialog';
import { ACTIVE_REG, type CategoryData, type Options } from './types';

const INDIVIDUAL = ['americano', 'mexicano'];
const POINTS = ['americano', 'mexicano', 'fixed_americano'];

const FORMAT_HINTS: Record<string, string> = {
    groups_knockout: 'Grupos todos contra todos y luego llave con los mejores de cada grupo.',
    knockout: 'Llave directa: quien pierde queda fuera (o pasa a consolación).',
    round_robin: 'Todas las parejas se enfrentan entre sí; gana quien suma más.',
    americano: 'Inscripción individual; las parejas rotan cada ronda y se cuentan puntos.',
    mexicano: 'Individual; cada ronda se arma según la tabla para partidos parejos.',
    fixed_americano: 'Parejas fijas que juegan todas contra todas a puntos.',
};

type NumOrEmpty = number | '';

/** Criterios de desempate (mismo orden y claves que TournamentCategory en el servidor). */
const TIEBREAKERS = ['wins', 'points', 'head_to_head', 'set_diff', 'game_diff', 'games_for'] as const;
const DEFAULT_TIEBREAKERS = ['wins', 'head_to_head', 'set_diff', 'game_diff', 'games_for'];
const AMERICANO_TIEBREAKERS = ['wins', 'game_diff', 'head_to_head', 'games_for'];
const defaultTiebreakers = (fmt: string) => (POINTS.includes(fmt) ? AMERICANO_TIEBREAKERS : DEFAULT_TIEBREAKERS);
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function tiebreakerLabel(rule: string, points: boolean): string {
    return (
        {
            wins: 'Partidos ganados',
            points: points ? 'Puntos totales' : 'Puntos de tabla',
            head_to_head: 'Enfrentamiento directo',
            set_diff: 'Diferencia de sets',
            game_diff: points ? 'Diferencia de puntos' : 'Diferencia de games',
            games_for: points ? 'Puntos a favor' : 'Games a favor',
        } as Record<string, string>
    )[rule];
}

/** Agrega o edita una categoría; muestra sólo los campos que aplican al formato elegido. */
export function CategoryFormDialog({
    open,
    onOpenChange,
    tournament,
    category,
    formats,
    genders,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    category?: CategoryData;
    formats: Options;
    genders: Options;
}) {
    const c = category;
    const mf = c?.match_format;
    const groups = useCategoryGroups();
    const form = useForm<{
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
        match_format: {
            sets: number;
            games_per_set: NumOrEmpty;
            golden_point: boolean;
            super_tiebreak: boolean;
            tiebreak_points: number;
            americano_points: NumOrEmpty;
            mode: 'points' | 'time';
            minutes: NumOrEmpty;
        };
        tiebreakers: string[];
    }>({
        name: c?.name ?? '',
        level: c?.level ?? '',
        gender: c?.gender.value ?? 'male',
        mixed_levels: c?.gender.value === 'mixed' ? initialMixedLevels(c, groups) : NO_MIXED_LEVELS,
        format: c?.format.value ?? 'groups_knockout',
        capacity: c ? (c.capacity ?? '') : '',
        price: c?.price ?? 0,
        group_size: c?.group_size ?? 3,
        qualifiers_per_group: c?.qualifiers_per_group ?? 2,
        has_consolation: c?.has_consolation ?? false,
        rounds: c?.rounds ?? '',
        match_format: {
            sets: mf?.sets ?? 3,
            games_per_set: mf?.games_per_set ?? 6,
            golden_point: mf?.golden_point ?? true,
            super_tiebreak: mf?.super_tiebreak ?? true,
            tiebreak_points: mf?.tiebreak_points ?? 11,
            americano_points: mf?.americano_points ?? 24,
            mode: mf?.mode ?? 'points',
            minutes: mf?.minutes ?? 20,
        },
        tiebreakers: c?.tiebreakers ?? defaultTiebreakers(c?.format.value ?? 'groups_knockout'),
    });
    const { data, setData, errors, processing } = form;
    const err = errors as Record<string, string | undefined>;
    const fmt = data.format;
    const individual = INDIVIDUAL.includes(fmt);
    const points = POINTS.includes(fmt);
    const locked = !!c?.has_draw;
    const setMf = <K extends keyof typeof data.match_format>(k: K, v: (typeof data.match_format)[K]) =>
        setData('match_format', { ...data.match_format, [k]: v });
    const intOrEmpty = (v: string): NumOrEmpty => (v === '' ? '' : parseInt(v, 10));
    const timed = points && data.match_format.mode === 'time';

    // Desempates: en americanos no se usan sets; en la tabla individual tampoco el enfrentamiento directo.
    const available = TIEBREAKERS.filter((r) => !(points && r === 'set_diff'));
    const chosen = data.tiebreakers.filter((r) => (available as readonly string[]).includes(r));
    const moveTb = (i: number, d: -1 | 1) => {
        const next = [...chosen];
        [next[i], next[i + d]] = [next[i + d], next[i]];
        setData('tiebreakers', next);
    };
    const pickFormat = (v: string) => {
        // Si el orden de desempates era el por defecto, pasa al del nuevo formato.
        const tb = sameList(data.tiebreakers, defaultTiebreakers(fmt)) ? defaultTiebreakers(v) : data.tiebreakers;
        setData((d) => ({ ...d, format: v, tiebreakers: tb }));
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        // El orden por defecto se guarda vacío: así sigue al formato si este cambia.
        form.transform((d) => ({
            ...d,
            level: d.gender === 'mixed' ? '' : d.level,
            tiebreakers: sameList(chosen, defaultTiebreakers(d.format)) ? [] : chosen,
        }));
        const opts = { preserveScroll: true, preserveState: true, onSuccess: () => onOpenChange(false) };
        if (c) form.put(route('admin.categories.update', { category: c.id }), opts);
        else
            form.post(route('admin.categories.store', { tournament: tournament.slug }), {
                ...opts,
                onSuccess: () => (form.reset(), onOpenChange(false)),
            });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">{c ? `Editar ${c.full_name}` : 'Agregar categoría'}</DialogTitle>
                    <DialogDescription>Define cupos, valor de la inscripción y cómo se juega.</DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="grid gap-5">
                    <div className="grid gap-4 sm:grid-cols-3">
                        <Field label="Nombre" error={errors.name} className="sm:col-span-2">
                            <Input
                                value={data.name}
                                onChange={(e) => setData('name', e.target.value)}
                                placeholder="Ej.: Cuarta, Damas C, Open"
                                autoFocus
                            />
                        </Field>
                        {data.gender !== 'mixed' && (
                            <Field label="Nivel" error={errors.level} hint="Opcional">
                                <CategorySelect value={data.level} onChange={(v) => setData('level', v)} emptyLabel="Sin restricción" />
                            </Field>
                        )}
                        <Field label="Rama" error={errors.gender}>
                            <NativeSelect value={data.gender} onChange={(e) => setData('gender', e.target.value)}>
                                {Object.entries(genders).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        {data.gender === 'mixed' ? (
                            <MixedLevelsField
                                className="sm:col-span-3"
                                value={data.mixed_levels}
                                onChange={(v) => setData('mixed_levels', v)}
                                error={Object.entries(err).find(([k]) => k.startsWith('mixed_levels'))?.[1]}
                            />
                        ) : (
                            /mixt/i.test(data.name) && (
                                <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 sm:col-span-3 dark:text-amber-300">
                                    ¿Es un mixto? Elige la rama «Mixto» para marcar qué categorías de hombres y de mujeres pueden jugar.
                                </p>
                            )
                        )}
                        <Field
                            label={individual ? 'Cupo máximo (opcional)' : 'Cupo de parejas (opcional)'}
                            error={errors.capacity}
                            hint="Vacío = sin límite."
                        >
                            <Input
                                type="number"
                                min={2}
                                max={256}
                                placeholder="Sin límite"
                                value={data.capacity}
                                onChange={(e) => setData('capacity', intOrEmpty(e.target.value))}
                            />
                        </Field>
                        {individual ? (
                            <Field label="Valor por jugador" error={errors.price}>
                                <MoneyInput value={data.price} onChange={(v) => setData('price', v)} />
                            </Field>
                        ) : (
                            <>
                                <Field label="Valor por persona" hint="Se cobra el doble por pareja.">
                                    <MoneyInput
                                        value={data.price === '' ? '' : Math.round(Number(data.price) / 2)}
                                        onChange={(v) => setData('price', v === '' ? '' : Number(v) * 2)}
                                    />
                                </Field>
                                <Field label="Valor por pareja" error={errors.price}>
                                    <MoneyInput value={data.price} onChange={(v) => setData('price', v)} />
                                </Field>
                            </>
                        )}
                    </div>

                    <div>
                        <div className="mb-2 text-[13px] font-medium">Formato</div>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {Object.entries(formats).map(([v, l]) => (
                                <button
                                    key={v}
                                    type="button"
                                    disabled={locked && v !== fmt}
                                    onClick={() => pickFormat(v)}
                                    className={cn(
                                        'rounded-xl border px-3 py-2.5 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40',
                                        v === fmt ? 'border-primary bg-primary/5 ring-primary/30 ring-2' : 'hover:border-primary/40',
                                    )}
                                >
                                    <span className="block font-semibold">{l}</span>
                                </button>
                            ))}
                        </div>
                        <p className="text-muted-foreground mt-2 text-xs">
                            {locked ? 'El cuadro ya está sorteado: el formato y el tamaño de grupo no se pueden cambiar.' : FORMAT_HINTS[fmt]}
                        </p>
                        {err.format && <p className="text-destructive mt-1 text-sm">{err.format}</p>}
                    </div>

                    <div className="bg-muted/30 rounded-2xl border p-4">
                        <div className="text-muted-foreground mb-3 text-xs font-bold tracking-wider uppercase">Reglas de juego</div>
                        <div className="grid gap-4 sm:grid-cols-3">
                            {fmt === 'groups_knockout' && (
                                <>
                                    <Field
                                        label="Parejas por grupo"
                                        error={errors.group_size}
                                        hint={`Grupos de ${data.group_size || 3}; si no cuadra, algunos quedan de ${(Number(data.group_size) || 3) + 1} (todos contra todos).`}
                                    >
                                        <Input
                                            type="number"
                                            min={3}
                                            max={6}
                                            disabled={locked}
                                            value={data.group_size}
                                            onChange={(e) => setData('group_size', intOrEmpty(e.target.value))}
                                        />
                                    </Field>
                                    <Field label="Clasifican por grupo" error={errors.qualifiers_per_group}>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={4}
                                            value={data.qualifiers_per_group}
                                            onChange={(e) => setData('qualifiers_per_group', intOrEmpty(e.target.value))}
                                        />
                                    </Field>
                                </>
                            )}
                            {individual && (
                                <Field label="Rondas" error={errors.rounds} hint="Vacío: se calcula solo.">
                                    <Input
                                        type="number"
                                        min={1}
                                        max={20}
                                        value={data.rounds}
                                        onChange={(e) => setData('rounds', intOrEmpty(e.target.value))}
                                    />
                                </Field>
                            )}
                            {points && (
                                <Field
                                    label="Cómo se juega"
                                    error={err['match_format.mode']}
                                    hint={
                                        timed ? 'Cada ronda dura lo mismo; puede terminar empatada.' : 'Cada partido termina al llegar a los puntos.'
                                    }
                                >
                                    <div className="bg-background ring-input grid h-10 grid-cols-2 gap-1 rounded-md p-1 ring-1">
                                        {(
                                            [
                                                ['points', 'A puntos'],
                                                ['time', 'Por tiempo'],
                                            ] as const
                                        ).map(([v, l]) => (
                                            <button
                                                key={v}
                                                type="button"
                                                onClick={() => setMf('mode', v)}
                                                className={cn(
                                                    'rounded text-sm font-semibold transition',
                                                    data.match_format.mode === v
                                                        ? 'bg-primary text-primary-foreground'
                                                        : 'text-muted-foreground hover:bg-muted',
                                                )}
                                            >
                                                {l}
                                            </button>
                                        ))}
                                    </div>
                                </Field>
                            )}
                            {timed ? (
                                <Field label="Minutos por ronda" error={err['match_format.minutes']}>
                                    <Input
                                        type="number"
                                        min={5}
                                        max={90}
                                        value={data.match_format.minutes}
                                        onChange={(e) => setMf('minutes', intOrEmpty(e.target.value))}
                                    />
                                </Field>
                            ) : points ? (
                                <Field label="Puntos por partido" error={err['match_format.americano_points']}>
                                    <Input
                                        type="number"
                                        min={8}
                                        max={64}
                                        value={data.match_format.americano_points}
                                        onChange={(e) => setMf('americano_points', intOrEmpty(e.target.value))}
                                    />
                                </Field>
                            ) : (
                                <>
                                    <Field label="Sets" error={err['match_format.sets']}>
                                        <div className="bg-background ring-input grid h-10 grid-cols-2 gap-1 rounded-md p-1 ring-1">
                                            {[1, 3].map((n) => (
                                                <button
                                                    key={n}
                                                    type="button"
                                                    onClick={() => setMf('sets', n)}
                                                    className={cn(
                                                        'rounded text-sm font-semibold transition',
                                                        data.match_format.sets === n
                                                            ? 'bg-primary text-primary-foreground'
                                                            : 'text-muted-foreground hover:bg-muted',
                                                    )}
                                                >
                                                    {n === 1 ? 'Un set' : 'Mejor de 3'}
                                                </button>
                                            ))}
                                        </div>
                                    </Field>
                                    <Field label="Games por set" error={err['match_format.games_per_set']}>
                                        <Input
                                            type="number"
                                            min={3}
                                            max={9}
                                            value={data.match_format.games_per_set}
                                            onChange={(e) => setMf('games_per_set', intOrEmpty(e.target.value))}
                                        />
                                    </Field>
                                </>
                            )}
                        </div>
                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            {!points && (
                                <ToggleRow
                                    label="Punto de oro"
                                    hint="En 40-40 se define en un punto."
                                    checked={data.match_format.golden_point}
                                    onChange={(v) => setMf('golden_point', v)}
                                />
                            )}
                            {!points && data.match_format.sets === 3 && (
                                <ToggleRow
                                    label="Súper tie-break"
                                    hint={`El tercer set se juega a ${data.match_format.tiebreak_points} puntos.`}
                                    checked={data.match_format.super_tiebreak}
                                    onChange={(v) => setMf('super_tiebreak', v)}
                                />
                            )}
                            {!points && data.match_format.sets === 3 && data.match_format.super_tiebreak && (
                                <Field label="Súper tie-break a" error={err['match_format.tiebreak_points']}>
                                    <NativeSelect
                                        value={String(data.match_format.tiebreak_points)}
                                        onChange={(ev) => setMf('tiebreak_points', parseInt(ev.target.value, 10))}
                                    >
                                        {[7, 10, 11, 15].map((n) => (
                                            <option key={n} value={n}>
                                                {n} puntos
                                            </option>
                                        ))}
                                    </NativeSelect>
                                </Field>
                            )}
                            {(fmt === 'groups_knockout' || fmt === 'knockout') && (
                                <ToggleRow
                                    label="Cuadro de consolación"
                                    hint="Quienes pierden en primera ronda siguen jugando."
                                    checked={data.has_consolation}
                                    onChange={(v) => setData('has_consolation', v)}
                                />
                            )}
                        </div>
                    </div>

                    {fmt !== 'knockout' && (
                        <div className="bg-muted/30 rounded-2xl border p-4">
                            <div className="mb-1 flex items-center justify-between gap-2">
                                <div className="text-muted-foreground text-xs font-bold tracking-wider uppercase">Orden de la tabla y desempates</div>
                                {!sameList(chosen, defaultTiebreakers(fmt)) && (
                                    <button
                                        type="button"
                                        className="text-primary text-xs font-semibold hover:underline"
                                        onClick={() => setData('tiebreakers', defaultTiebreakers(fmt))}
                                    >
                                        Usar el orden por defecto
                                    </button>
                                )}
                            </div>
                            <p className="text-muted-foreground mb-3 text-xs">
                                Se aplican en este orden: si dos {individual ? 'jugadores' : 'parejas'} empatan en el primero, decide el segundo, y
                                así.
                                {individual && ' En la tabla individual no se usa el enfrentamiento directo.'}
                            </p>
                            <ol className="grid gap-1.5">
                                {chosen.map((r, i) => (
                                    <li key={r} className="bg-background flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm">
                                        <span className="text-muted-foreground w-5 font-mono text-xs">{i + 1}.</span>
                                        <span
                                            className={cn(
                                                'flex-1 font-medium',
                                                individual && r === 'head_to_head' && 'text-muted-foreground line-through',
                                            )}
                                        >
                                            {tiebreakerLabel(r, points)}
                                        </span>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="size-7"
                                            disabled={i === 0}
                                            onClick={() => moveTb(i, -1)}
                                            aria-label="Subir"
                                        >
                                            <ArrowUp className="size-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="size-7"
                                            disabled={i === chosen.length - 1}
                                            onClick={() => moveTb(i, 1)}
                                            aria-label="Bajar"
                                        >
                                            <ArrowDown className="size-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="text-muted-foreground hover:text-destructive size-7"
                                            disabled={chosen.length === 1}
                                            onClick={() =>
                                                setData(
                                                    'tiebreakers',
                                                    chosen.filter((x) => x !== r),
                                                )
                                            }
                                            aria-label="Quitar"
                                        >
                                            <X className="size-4" />
                                        </Button>
                                    </li>
                                ))}
                            </ol>
                            {available.some((r) => !chosen.includes(r)) && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {available
                                        .filter((r) => !chosen.includes(r))
                                        .map((r) => (
                                            <button
                                                key={r}
                                                type="button"
                                                onClick={() => setData('tiebreakers', [...chosen, r])}
                                                className="hover:border-primary/50 hover:text-foreground text-muted-foreground inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs font-medium"
                                            >
                                                <Plus className="size-3" /> {tiebreakerLabel(r, points)}
                                            </button>
                                        ))}
                                </div>
                            )}
                            {err.tiebreakers && <p className="text-destructive mt-1 text-sm">{err.tiebreakers}</p>}
                        </div>
                    )}

                    {/* Vista previa en palabras (misma que en el asistente de nuevo torneo). */}
                    <FormatPreview
                        category={data}
                        teams={(() => {
                            const active = c?.registrations.filter((r) => ACTIVE_REG.includes(r.status.value)).length ?? 0;
                            return active >= 2 ? active : undefined;
                        })()}
                    />

                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={processing}>
                            {processing && <Loader2 className="animate-spin" />}
                            {c ? 'Guardar categoría' : 'Agregar categoría'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
