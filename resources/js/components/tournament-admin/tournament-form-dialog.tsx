import { Field, NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { addDaysIso, todayIso } from '@/lib/format';
import type { Tournament } from '@/types';
import { useForm } from '@inertiajs/react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Options } from './types';

/** Crea (sin `tournament`) o edita un torneo. */
export function TournamentFormDialog({
    open,
    onOpenChange,
    tournament,
    types,
    statuses,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament?: Tournament;
    types: Options;
    statuses?: Options;
}) {
    const t = tournament;
    const form = useForm({
        name: t?.name ?? '',
        type: t?.type.value ?? 'tournament',
        status: t?.status.value ?? 'registration',
        description: t?.description ?? '',
        starts_on: t?.starts_on ?? todayIso(),
        ends_on: t?.ends_on ?? '',
        registration_closes_at: t?.registration_closes_at ?? '',
        is_public: t?.is_public ?? true,
        awards_ranking: t?.awards_ranking ?? true,
        ranking_multiplier: t?.ranking_multiplier ?? 100,
        is_home: (t?.is_home ?? null) as boolean | null,
        matches_per_pair: t?.matches_per_pair ?? 2,
        allow_unavailability: t?.allow_unavailability ?? true,
        require_accounts: t?.require_accounts ?? true,
        unavailability_mode: (t?.unavailability_mode ?? 'simple') as 'simple' | 'flexible',
        unavailability_until: t?.unavailability_until ?? '',
        prizes: t?.prizes ?? '',
        payment_info: t?.payment_info ?? '',
        rules: t?.rules ?? '',
        venue: t?.venue ?? '',
        cover: null as File | null,
        remove_cover: false as boolean,
    });
    const { data, setData, errors, processing } = form;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (t) {
            // Con flyer el envío es multipart: PUT se simula con _method (Laravel no lee archivos en PUT).
            form.transform((d) => ({ ...d, _method: 'put' }));
            form.post(route('admin.tournaments.update', { tournament: t.slug }), {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => onOpenChange(false),
            });
        } else {
            form.post(route('admin.tournaments.store'), { onSuccess: () => form.reset() });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">{t ? 'Editar torneo' : 'Nuevo torneo'}</DialogTitle>
                    <DialogDescription>
                        {t
                            ? 'Los cambios se publican de inmediato en la página del torneo.'
                            : 'Después podrás agregar categorías, inscribir parejas y sortear.'}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="grid gap-4">
                    <Field label="Nombre" error={errors.name}>
                        <Input value={data.name} onChange={(e) => setData('name', e.target.value)} placeholder="Ej.: Torneo de Otoño" autoFocus />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Tipo" error={errors.type}>
                            <NativeSelect value={data.type} onChange={(e) => setData('type', e.target.value)}>
                                {Object.entries(types).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </NativeSelect>
                        </Field>
                        {statuses ? (
                            <Field label="Estado" error={errors.status}>
                                <NativeSelect value={data.status} onChange={(e) => setData('status', e.target.value)}>
                                    {Object.entries(statuses).map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                        ) : (
                            <Field label="Cierre de inscripciones" error={errors.registration_closes_at}>
                                <Input
                                    type="datetime-local"
                                    value={data.registration_closes_at}
                                    onChange={(e) => setData('registration_closes_at', e.target.value)}
                                />
                            </Field>
                        )}
                        <Field label="Comienza" error={errors.starts_on}>
                            <Input type="date" value={data.starts_on} onChange={(e) => setData('starts_on', e.target.value)} />
                        </Field>
                        <Field label="Termina" error={errors.ends_on} hint="Déjalo vacío si dura un día.">
                            <Input type="date" value={data.ends_on} min={data.starts_on} onChange={(e) => setData('ends_on', e.target.value)} />
                        </Field>
                        {statuses && (
                            <Field label="Cierre de inscripciones" error={errors.registration_closes_at} className="sm:col-span-2">
                                <Input
                                    type="datetime-local"
                                    value={data.registration_closes_at}
                                    onChange={(e) => setData('registration_closes_at', e.target.value)}
                                />
                            </Field>
                        )}
                    </div>
                    <Field label="Lugar" error={errors.venue} hint="Club o dirección donde se juega. Vacío = en el club.">
                        <Input
                            value={data.venue}
                            onChange={(e) => setData('venue', e.target.value)}
                            placeholder="Ej.: Club Padelíssimo, Av. Los Leones 123"
                        />
                    </Field>
                    <FlyerField
                        current={t?.cover && !data.remove_cover ? t.cover : null}
                        file={data.cover}
                        error={errors.cover}
                        onFile={(f) => setData((d) => ({ ...d, cover: f, remove_cover: false }))}
                        onRemove={() => setData((d) => ({ ...d, cover: null, remove_cover: true }))}
                    />
                    <Field label="Descripción" error={errors.description}>
                        <Textarea
                            rows={3}
                            value={data.description}
                            onChange={(e) => setData('description', e.target.value)}
                            placeholder="Lo que verán los jugadores en la página del torneo."
                        />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Premios" error={errors.prizes}>
                            <Textarea
                                rows={3}
                                value={data.prizes}
                                onChange={(e) => setData('prizes', e.target.value)}
                                placeholder="Ej.: Paletas para campeones, trofeos…"
                            />
                        </Field>
                        <Field label="Reglamento" error={errors.rules}>
                            <Textarea
                                rows={3}
                                value={data.rules}
                                onChange={(e) => setData('rules', e.target.value)}
                                placeholder="Formato, puntualidad, W.O.…"
                            />
                        </Field>
                    </div>
                    <Field label="¿Cómo se paga la inscripción?" error={errors.payment_info} hint="Lo verá el jugador al inscribirse.">
                        <Textarea
                            rows={2}
                            value={data.payment_info}
                            onChange={(e) => setData('payment_info', e.target.value)}
                            placeholder="Ej.: En el club antes del primer partido, o transferencia a…"
                        />
                    </Field>
                    {data.type === 'interclub' && (
                        <InterclubFields
                            isHome={data.is_home}
                            onHome={(v) => setData('is_home', v)}
                            perPair={data.matches_per_pair}
                            onPerPair={(v) => setData('matches_per_pair', v)}
                            errors={errors}
                        />
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                        <ToggleRow
                            label="Visible en el sitio del club"
                            hint="Aparece en la cartelera pública."
                            checked={data.is_public}
                            onChange={(v) => setData('is_public', v)}
                        />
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
                            label="Restricciones horarias"
                            hint="Las parejas indican al inscribirse los horarios en que no pueden jugar; la programación los respeta."
                            checked={data.allow_unavailability}
                            onChange={(v) => setData('allow_unavailability', v)}
                        />
                    </div>
                    {data.type !== 'interclub' && (
                        <ToggleRow
                            label="Solo jugadores registrados"
                            hint="Los dos integrantes deben tener su cuenta en la plataforma para inscribirse en línea."
                            checked={data.require_accounts}
                            onChange={(v) => setData('require_accounts', v)}
                        />
                    )}
                    {data.allow_unavailability && data.type !== 'interclub' && (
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
                    <DialogFooter className="gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={processing}>
                            {processing && <Loader2 className="animate-spin" />}
                            {t ? 'Guardar cambios' : 'Crear torneo'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Flyer del torneo: se muestra grande en la página pública. */
function FlyerField({
    current,
    file,
    error,
    onFile,
    onRemove,
}: {
    current: string | null;
    file: File | null;
    error?: string;
    onFile: (f: File | null) => void;
    onRemove: () => void;
}) {
    const [preview, setPreview] = useState<string | null>(null);
    useEffect(() => {
        if (!file) {
            setPreview(null);
            return;
        }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);
    const shown = preview ?? current;
    return (
        <Field label="Flyer" error={error} hint="Imagen de hasta 4 MB. Se ve grande en la página del torneo.">
            <div className="flex items-center gap-3">
                {shown ? (
                    <img src={shown} alt="Flyer" className="h-24 w-20 rounded-lg border object-cover" />
                ) : (
                    <span className="bg-muted text-muted-foreground flex h-24 w-20 items-center justify-center rounded-lg border">
                        <ImagePlus className="size-5" />
                    </span>
                )}
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" asChild>
                        <label className="cursor-pointer">
                            <ImagePlus /> {shown ? 'Cambiar flyer' : 'Subir flyer'}
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
                        </label>
                    </Button>
                    {shown && (
                        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
                            <Trash2 /> Quitar
                        </Button>
                    )}
                </div>
            </div>
        </Field>
    );
}

export function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
    return (
        <label className="bg-muted/30 flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5">
            <span className="min-w-0">
                <span className="block text-sm font-medium">{label}</span>
                {hint && <span className="text-muted-foreground block text-xs">{hint}</span>}
            </span>
            <Switch checked={checked} onCheckedChange={(v) => onChange(v === true)} />
        </label>
    );
}

/** Límites de las restricciones horarias que indican los jugadores: qué pueden marcar y desde cuándo se bloquean. */
export function UnavailabilityLimits({
    mode,
    until,
    startsOn,
    endsOn,
    onMode,
    onUntil,
    error,
}: {
    mode: 'simple' | 'flexible';
    until: string;
    startsOn: string;
    endsOn: string;
    onMode: (v: 'simple' | 'flexible') => void;
    onUntil: (v: string) => void;
    error?: string;
}) {
    // Atajo: el último sábado del torneo a mediodía (después vienen las instancias finales).
    const saturday = (() => {
        if (!startsOn) return null;
        const last = endsOn && endsOn >= startsOn ? endsOn : startsOn;
        for (let i = 0; i < 7; i++) {
            const d = addDaysIso(last, -i);
            if (d < startsOn) return null;
            if (new Date(d + 'T12:00:00').getDay() === 6) return d;
        }
        return null;
    })();

    return (
        <div className="bg-muted/30 grid gap-4 rounded-xl border p-3 sm:grid-cols-2">
            <Field label="Qué pueden marcar los jugadores">
                <NativeSelect value={mode} onChange={(e) => onMode(e.target.value as 'simple' | 'flexible')}>
                    <option value="simple">Solo «no puedo AM» o «no puedo PM»</option>
                    <option value="flexible">Cualquier horario (franjas y horas exactas)</option>
                </NativeSelect>
            </Field>
            <Field label="Bloquear restricciones desde" error={error} hint="Desde ese momento nadie puede poner restricciones. Vacío: sin bloqueo.">
                <Input type="datetime-local" value={until} onChange={(e) => onUntil(e.target.value)} />
                {saturday && until !== `${saturday}T12:00` && (
                    <button
                        type="button"
                        className="text-primary justify-self-start text-xs font-semibold hover:underline"
                        onClick={() => onUntil(`${saturday}T12:00`)}
                    >
                        Usar sábado a mediodía
                    </button>
                )}
            </Field>
        </div>
    );
}

const MULTIPLIERS: [number, string][] = [
    [100, 'Normales'],
    [150, '1,5 veces (150 %)'],
    [200, 'Dobles'],
    [300, 'Triples'],
];

/** Puntos de ranking que entrega el torneo: sirve para premiar fechas difíciles (p. ej. puntos dobles en invierno). */
export function MultiplierField({ value, onChange, error }: { value: number; onChange: (v: number) => void; error?: string }) {
    const options = MULTIPLIERS.some(([v]) => v === value) ? MULTIPLIERS : [...MULTIPLIERS, [value, `${value} %`] as [number, string]];
    return (
        <Field label="Puntos de ranking" error={error} hint="Puntos dobles en fechas difíciles (invierno, feriados) para motivar a jugar.">
            <NativeSelect value={value} onChange={(e) => onChange(Number(e.target.value))}>
                {options.map(([v, l]) => (
                    <option key={v} value={v}>
                        {l}
                    </option>
                ))}
            </NativeSelect>
        </Field>
    );
}

/** Interclub: local o visita y, al crearlo, los equipos rivales (luego se manejan en la ficha, en «Equipos»). */
export function InterclubFields({
    rival,
    isHome,
    onRival,
    onHome,
    perPair,
    onPerPair,
    errors,
}: {
    rival?: string;
    isHome: boolean | null;
    onRival?: (v: string) => void;
    perPair: number;
    onPerPair: (v: number) => void;
    onHome: (v: boolean | null) => void;
    errors: Partial<Record<string, string>>;
}) {
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            {onRival && (
                <Field label="Equipos rivales" error={errors.rival_teams} hint="Sepáralos con comas. Tu club ya está incluido.">
                    <Input value={rival ?? ''} onChange={(e) => onRival(e.target.value)} placeholder="Ej.: Pádel del Sol, Club Norte" />
                </Field>
            )}
            <Field label="¿Dónde se juega?" error={errors.is_home} hint="De local, tu club arma los cruces y los cargas en «Partidos».">
                <div className="grid grid-cols-2 gap-2">
                    {(
                        [
                            [true, 'Local'],
                            [false, 'Visita'],
                        ] as const
                    ).map(([v, l]) => (
                        <button
                            key={l}
                            type="button"
                            onClick={() => onHome(isHome === v ? null : v)}
                            className={`h-10 rounded-md border text-sm font-semibold transition ${isHome === v ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent'}`}
                        >
                            {l}
                        </button>
                    ))}
                </div>
            </Field>
            <Field label="Partidos por pareja" error={errors.matches_per_pair} hint="Cuántos partidos juega cada pareja en su categoría.">
                <Input type="number" min={1} max={10} value={perPair} onChange={(e) => onPerPair(Math.max(1, Number(e.target.value) || 1))} />
            </Field>
        </div>
    );
}
