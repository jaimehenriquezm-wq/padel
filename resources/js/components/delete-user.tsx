import { Field } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useForm } from '@inertiajs/react';
import { TriangleAlert } from 'lucide-react';
import { FormEventHandler, useRef } from 'react';

export default function DeleteUser() {
    const passwordInput = useRef<HTMLInputElement>(null);
    const { data, setData, delete: destroy, processing, reset, errors, clearErrors } = useForm({ password: '' });

    const closeModal = () => {
        clearErrors();
        reset();
    };

    const deleteUser: FormEventHandler = (e) => {
        e.preventDefault();
        destroy(route('profile.destroy'), {
            preserveScroll: true,
            onSuccess: () => closeModal(),
            onError: () => passwordInput.current?.focus(),
            onFinish: () => reset(),
        });
    };

    return (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-5 sm:p-6 dark:border-rose-500/25 dark:bg-rose-500/5">
            <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
                    <TriangleAlert className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-bold">Eliminar cuenta</h2>
                    <p className="text-muted-foreground mt-1 text-sm">Se borrarán tus datos de acceso. Esta acción no se puede deshacer.</p>
                    <Dialog>
                        <DialogTrigger asChild>
                            <Button variant="destructive" className="mt-4">
                                Eliminar mi cuenta
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogTitle>¿Seguro que quieres eliminar tu cuenta?</DialogTitle>
                            <DialogDescription>
                                Una vez eliminada, perderás el acceso a tus reservas e inscripciones. Ingresa tu contraseña para confirmar.
                            </DialogDescription>
                            <form className="grid gap-6" onSubmit={deleteUser}>
                                <Field error={errors.password}>
                                    <Input
                                        id="password"
                                        type="password"
                                        ref={passwordInput}
                                        value={data.password}
                                        onChange={(e) => setData('password', e.target.value)}
                                        placeholder="Tu contraseña"
                                        autoComplete="current-password"
                                    />
                                </Field>
                                <DialogFooter className="gap-2">
                                    <DialogClose asChild>
                                        <Button type="button" variant="outline" onClick={closeModal}>
                                            Cancelar
                                        </Button>
                                    </DialogClose>
                                    <Button type="submit" variant="destructive" disabled={processing}>
                                        Eliminar cuenta
                                    </Button>
                                </DialogFooter>
                            </form>
                        </DialogContent>
                    </Dialog>
                </div>
            </div>
        </section>
    );
}
