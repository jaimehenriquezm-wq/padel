import { Field } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SettingsLayout, { SettingsCard } from '@/layouts/settings/layout';
import { Transition } from '@headlessui/react';
import { useForm } from '@inertiajs/react';
import { Check, LoaderCircle } from 'lucide-react';
import { FormEventHandler, useRef } from 'react';

export default function Password() {
    const passwordInput = useRef<HTMLInputElement>(null);
    const currentPasswordInput = useRef<HTMLInputElement>(null);

    const { data, setData, errors, put, reset, processing, recentlySuccessful } = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });

    const updatePassword: FormEventHandler = (e) => {
        e.preventDefault();
        put(route('password.update'), {
            preserveScroll: true,
            onSuccess: () => reset(),
            onError: (errors) => {
                if (errors.password) {
                    reset('password', 'password_confirmation');
                    passwordInput.current?.focus();
                }
                if (errors.current_password) {
                    reset('current_password');
                    currentPasswordInput.current?.focus();
                }
            },
        });
    };

    return (
        <SettingsLayout title="Contraseña">
            <SettingsCard title="Cambiar contraseña" description="Usa una contraseña larga y que no repitas en otros sitios.">
                <form onSubmit={updatePassword} className="grid gap-5">
                    <Field label="Contraseña actual" htmlFor="current_password" error={errors.current_password}>
                        <Input
                            id="current_password"
                            ref={currentPasswordInput}
                            value={data.current_password}
                            onChange={(e) => setData('current_password', e.target.value)}
                            type="password"
                            autoComplete="current-password"
                            placeholder="Tu contraseña actual"
                        />
                    </Field>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <Field label="Nueva contraseña" htmlFor="password" error={errors.password}>
                            <Input
                                id="password"
                                ref={passwordInput}
                                value={data.password}
                                onChange={(e) => setData('password', e.target.value)}
                                type="password"
                                autoComplete="new-password"
                                placeholder="Mínimo 8 caracteres"
                            />
                        </Field>
                        <Field label="Repite la nueva contraseña" htmlFor="password_confirmation" error={errors.password_confirmation}>
                            <Input
                                id="password_confirmation"
                                value={data.password_confirmation}
                                onChange={(e) => setData('password_confirmation', e.target.value)}
                                type="password"
                                autoComplete="new-password"
                                placeholder="Confírmala"
                            />
                        </Field>
                    </div>
                    <div className="flex items-center gap-4">
                        <Button disabled={processing}>
                            {processing && <LoaderCircle className="size-4 animate-spin" />}
                            Guardar contraseña
                        </Button>
                        <Transition
                            show={recentlySuccessful}
                            enter="transition ease-in-out"
                            enterFrom="opacity-0"
                            leave="transition ease-in-out"
                            leaveTo="opacity-0"
                        >
                            <p className="flex items-center gap-1 text-sm text-emerald-600">
                                <Check className="size-4" /> Contraseña actualizada
                            </p>
                        </Transition>
                    </div>
                </form>
            </SettingsCard>
        </SettingsLayout>
    );
}
