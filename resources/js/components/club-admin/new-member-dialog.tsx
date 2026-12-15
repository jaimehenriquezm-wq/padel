import { emptyMember, MemberFields, type MemberFormData } from '@/components/club-admin/member-form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useForm } from '@inertiajs/react';
import { UserPlus } from 'lucide-react';
import { useEffect } from 'react';

/** Perfil de personal que se propone al agregar personal: Recepción si se puede, si no el primero asignable. */
function defaultStaffProfile(assignable: string[]): string[] {
    const staff = assignable.filter((r) => r !== 'jugador' && r !== 'profesor');
    if (staff.includes('recepcion')) return ['recepcion'];

    return staff.length ? [staff[0]] : ['jugador'];
}

/**
 * Alta de una persona en el club (admin.members.store). Con `staff`, el formulario parte con un
 * perfil de personal marcado y sin «Jugador»: es el botón «Agregar personal» de Turnos.
 */
export function NewMemberDialog({
    open,
    onOpenChange,
    roles,
    canManageRoles,
    assignable,
    staff = false,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    roles: Record<string, string>;
    canManageRoles: boolean;
    assignable: string[];
    staff?: boolean;
}) {
    const initial = (): MemberFormData => ({ ...emptyMember, roles: staff ? defaultStaffProfile(assignable) : emptyMember.roles });
    const form = useForm<MemberFormData>(initial());

    // Cada vez que se abre parte limpio (y con el perfil propuesto).
    useEffect(() => {
        if (open) {
            form.setData(initial());
            form.clearErrors();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, member_until: d.is_member ? d.member_until : '' }));
        form.post(route('admin.members.store'), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle>{staff ? 'Agregar personal' : 'Nuevo jugador'}</DialogTitle>
                        <DialogDescription>
                            {staff
                                ? 'Elige su perfil de personal. Si le pones correo, recibe una invitación para crear su clave y entrar al panel. Si ya tiene cuenta en Padelea, se suma con ella.'
                                : 'Si el correo o el RUT ya existen en Padelea, lo sumamos al club con su cuenta actual.'}
                        </DialogDescription>
                    </DialogHeader>
                    <MemberFields
                        data={form.data}
                        setData={form.setData}
                        errors={form.errors}
                        roles={roles}
                        canManageRoles={canManageRoles}
                        assignable={assignable}
                    />
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <UserPlus /> {staff ? 'Agregar al personal' : 'Registrar jugador'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
