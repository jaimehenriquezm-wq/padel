import { Field, NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { todayIso } from '@/lib/format';
import type { Tournament } from '@/types';
import { useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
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
        prizes: t?.prizes ?? '',
        rules: t?.rules ?? '',
    });
    const { data, setData, errors, processing } = form;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (t) {
            form.put(route('admin.tournaments.update', { tournament: t.slug }), {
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
                    </div>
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
