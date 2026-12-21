import { LockNote, SimpleUnavailability } from '@/components/club/simple-unavailability';
import { UnavailabilityEditor } from '@/components/padel/unavailability-editor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Tournament, Unavailability } from '@/types';
import { router } from '@inertiajs/react';
import { Clock } from 'lucide-react';
import { useState } from 'react';

/** Restricciones horarias de la propia inscripción: se ven siempre y se editan mientras la categoría no tenga partidos programados. */
export function MyAvailability({
    tournament,
    registrationId,
    items,
    text,
    canEdit,
}: {
    tournament: Tournament;
    registrationId: number;
    items: Unavailability[];
    text: string | null;
    canEdit: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [value, setValue] = useState<Unavailability[]>(items);
    const [busy, setBusy] = useState(false);
    if (!tournament.allow_unavailability && !text) return null;

    const save = () => {
        setBusy(true);
        router.put(
            route('club.tournaments.availability', { tournament: tournament.slug, registration: registrationId }),
            { unavailability: value },
            {
                preserveScroll: true,
                onSuccess: (page) => !(page.props.flash as { error?: string } | undefined)?.error && setOpen(false),
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <div className="mt-1.5 text-xs">
            <div className="text-muted-foreground flex items-start gap-1">
                <Clock className="mt-0.5 size-3 shrink-0" />
                <span>{text ?? 'Sin restricciones horarias.'}</span>
            </div>
            {canEdit && (
                <Dialog
                    open={open}
                    onOpenChange={(v) => {
                        setOpen(v);
                        if (v) setValue(items);
                    }}
                >
                    <button type="button" onClick={() => setOpen(true)} className="text-club mt-1 font-semibold underline">
                        {text ? 'Cambiar horarios' : 'Indicar horarios en que no podemos jugar'}
                    </button>
                    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Horarios en que no pueden jugar</DialogTitle>
                            <DialogDescription>
                                El club los tendrá en cuenta al programar los partidos. Puedes cambiarlos hasta que se programen los partidos de tu
                                categoría.
                            </DialogDescription>
                        </DialogHeader>
                        {tournament.unavailability_mode === 'flexible' ? (
                            <>
                                <UnavailabilityEditor days={tournament.days ?? [tournament.starts_on]} value={value} onChange={setValue} />
                                <LockNote until={tournament.unavailability_until} />
                            </>
                        ) : (
                            <SimpleUnavailability
                                days={tournament.days ?? [tournament.starts_on]}
                                until={tournament.unavailability_until}
                                value={value}
                                onChange={setValue}
                            />
                        )}
                        <DialogFooter className="gap-2">
                            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                Volver
                            </Button>
                            <Button type="button" disabled={busy} onClick={save} className="bg-club hover:bg-club/90 text-white">
                                Guardar
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
