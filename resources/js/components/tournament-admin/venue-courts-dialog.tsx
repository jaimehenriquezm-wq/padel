import { EmptyState } from '@/components/padel/empty-state';
import { Field } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { Tournament } from '@/types';
import { router, useForm } from '@inertiajs/react';
import { Loader2, MapPin, Plus, Trash2 } from 'lucide-react';
import { keep } from './types';

export interface VenueCourt {
    id: number;
    name: string;
    venue: string | null;
    matches: number;
}

/** Canchas de otros clubes: sólo existen para este torneo (no aparecen en reservas, grilla ni tarifas). */
export function VenueCourtsDialog({
    open,
    onOpenChange,
    tournament,
    courts,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    courts: VenueCourt[];
}) {
    const lastVenue = courts[courts.length - 1]?.venue ?? '';
    const form = useForm({ name: `Cancha ${courts.length + 1}`, venue: lastVenue });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Canchas de otros clubes</DialogTitle>
                    <DialogDescription>
                        Si parte del torneo se juega en otro club, agrega sus canchas aquí. Sólo existen para este torneo: no aparecen en las
                        reservas, la grilla ni las tarifas de tu club.
                    </DialogDescription>
                </DialogHeader>

                {courts.length === 0 ? (
                    <EmptyState icon={MapPin} title="Sin canchas externas" description="Todas las canchas del torneo son de tu club." />
                ) : (
                    <ul className="divide-y rounded-2xl border">
                        {courts.map((c) => (
                            <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                                <MapPin className="text-primary size-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                    <div className="truncate text-sm font-semibold">{c.name}</div>
                                    <div className="text-muted-foreground truncate text-xs">
                                        {c.venue} · {c.matches === 1 ? '1 partido' : `${c.matches} partidos`}
                                    </div>
                                </div>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    className="text-muted-foreground hover:text-destructive size-8"
                                    disabled={c.matches > 0}
                                    title={c.matches > 0 ? 'Tiene partidos asignados: cámbialos de cancha antes de quitarla.' : 'Quitar cancha'}
                                    aria-label="Quitar cancha"
                                    onClick={() =>
                                        router.delete(route('admin.tournaments.courts.destroy', { tournament: tournament.slug, court: c.id }), keep)
                                    }
                                >
                                    <Trash2 />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}

                <form
                    className="grid gap-3 rounded-2xl border p-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(route('admin.tournaments.courts.store', { tournament: tournament.slug }), {
                            ...keep,
                            onSuccess: () => form.setData('name', `Cancha ${courts.length + 2}`),
                        });
                    }}
                >
                    <div className="text-sm font-bold">Agregar cancha de otro club</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Nombre" error={form.errors.name}>
                            <Input value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} placeholder="Cancha 1" />
                        </Field>
                        <Field label="Club o lugar" error={form.errors.venue}>
                            <Input value={form.data.venue} onChange={(e) => form.setData('venue', e.target.value)} placeholder="Club Norte" />
                        </Field>
                    </div>
                    <div className="flex justify-end">
                        <Button type="submit" disabled={form.processing || !form.data.name || !form.data.venue}>
                            {form.processing ? <Loader2 className="animate-spin" /> : <Plus />} Agregar cancha
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
