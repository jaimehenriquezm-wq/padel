import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { ToggleRow } from './tournament-form-dialog';
import { type CategoryData, type Options } from './types';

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
    const form = useForm<{
        name: string;
        level: string;
        gender: string;
        format: string;
        capacity: NumOrEmpty;
        price: NumOrEmpty;
        group_size: NumOrEmpty;
        qualifiers_per_group: NumOrEmpty;
        has_consolation: boolean;
        rounds: NumOrEmpty;
        match_format: { sets: number; games_per_set: NumOrEmpty; golden_point: boolean; super_tiebreak: boolean; americano_points: NumOrEmpty };
    }>({
        name: c?.name ?? '',
        level: c?.level ?? '',
        gender: c?.gender.value ?? 'male',
        format: c?.format.value ?? 'groups_knockout',
        capacity: c?.capacity ?? 16,
        price: c?.price ?? 0,
        group_size: c?.group_size ?? 4,
        qualifiers_per_group: c?.qualifiers_per_group ?? 2,
        has_consolation: c?.has_consolation ?? false,
        rounds: c?.rounds ?? '',
        match_format: {
            sets: mf?.sets ?? 3,
            games_per_set: mf?.games_per_set ?? 6,
            golden_point: mf?.golden_point ?? true,
            super_tiebreak: mf?.super_tiebreak ?? true,
            americano_points: mf?.americano_points ?? 24,
        },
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

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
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
                        <Field label="Nivel" error={errors.level} hint="Opcional">
                            <Input value={data.level} onChange={(e) => setData('level', e.target.value)} placeholder="Ej.: 4ta" />
                        </Field>
                        <Field label="Rama" error={errors.gender}>
                            <NativeSelect value={data.gender} onChange={(e) => setData('gender', e.target.value)}>
                                {Object.entries(genders).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field label={individual ? 'Cupos (jugadores)' : 'Cupos (parejas)'} error={errors.capacity}>
                            <Input
                                type="number"
                                min={2}
                                max={128}
                                value={data.capacity}
                                onChange={(e) => setData('capacity', intOrEmpty(e.target.value))}
                            />
                        </Field>
                        <Field label={individual ? 'Valor por jugador' : 'Valor por pareja'} error={errors.price}>
                            <MoneyInput value={data.price} onChange={(v) => setData('price', v)} />
                        </Field>
                    </div>

                    <div>
                        <div className="mb-2 text-[13px] font-medium">Formato</div>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {Object.entries(formats).map(([v, l]) => (
                                <button
                                    key={v}
                                    type="button"
                                    disabled={locked && v !== fmt}
                                    onClick={() => setData('format', v)}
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
                                    <Field label="Parejas por grupo" error={errors.group_size}>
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
                            {points ? (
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
                                    hint="El tercer set se juega a 10 puntos."
                                    checked={data.match_format.super_tiebreak}
                                    onChange={(v) => setMf('super_tiebreak', v)}
                                />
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
