import { UnavailabilityEditor } from '@/components/padel/unavailability-editor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Registration, Unavailability } from '@/types';
import { router } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { keep } from './types';

/** El personal edita las restricciones horarias de una inscripción (en cualquier momento; queda en la auditoría). */
export function AvailabilityDialog({ reg, days, onClose }: { reg: Registration | null; days: string[]; onClose: () => void }) {
    return (
        <Dialog open={!!reg} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-lg">{reg && <AvailabilityForm key={reg.id} reg={reg} days={days} onClose={onClose} />}</DialogContent>
        </Dialog>
    );
}

function AvailabilityForm({ reg, days, onClose }: { reg: Registration; days: string[]; onClose: () => void }) {
    const [items, setItems] = useState<Unavailability[]>(reg.unavailability ?? []);
    const [busy, setBusy] = useState(false);
    const save = () => {
        setBusy(true);
        router.put(
            route('admin.registrations.availability', { registration: reg.id }),
            { unavailability: items },
            {
                ...keep,
                onSuccess: (page) => !(page.props.flash as { error?: string } | undefined)?.error && onClose(),
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <>
            <DialogHeader>
                <DialogTitle className="font-display text-xl">Restricciones horarias</DialogTitle>
                <DialogDescription>
                    Momentos en que {reg.name} no puede jugar. La programación automática los respeta; si asignas a mano un horario que choca, se pide
                    confirmar que lo acordaste con la pareja.
                </DialogDescription>
            </DialogHeader>
            <UnavailabilityEditor days={days} value={items} onChange={setItems} />
            {items.length === 0 && <p className="text-muted-foreground text-sm">Sin restricciones: puede jugar a cualquier hora del torneo.</p>}
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="button" onClick={save} disabled={busy}>
                    {busy && <Loader2 className="animate-spin" />} Guardar
                </Button>
            </DialogFooter>
        </>
    );
}
