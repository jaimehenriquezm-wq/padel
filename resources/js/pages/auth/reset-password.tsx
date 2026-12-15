import { Field } from '@/components/padel/field';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AuthLayout from '@/layouts/auth-layout';
import type { SharedData } from '@/types';
import { useForm, usePage } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { FormEventHandler } from 'react';

type ResetPasswordForm = {
    token: string;
    email: string;
    password: string;
    password_confirmation: string;
    invitation: boolean;
};

export default function ResetPassword({ token, email, invitation = false }: { token: string; email: string; invitation?: boolean }) {
    const { club } = usePage<SharedData>().props;
    const { data, setData, post, processing, errors, reset } = useForm<ResetPasswordForm>({
        token,
        email,
        invitation,
        password: '',
        password_confirmation: '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('password.store'), { onFinish: () => reset('password', 'password_confirmation') });
    };

    return (
        <AuthLayout
            title={invitation ? 'Crea tu clave' : 'Crea una nueva contraseña'}
            description={
                !invitation
                    ? 'Elige una contraseña segura que no uses en otros sitios.'
                    : club?.edition === 'full'
                      ? 'Con tu clave podrás reservar cancha, inscribirte en torneos y ver tu ranking.'
                      : 'Con tu clave podrás inscribirte en torneos, seguir tus partidos y ver tu ranking.'
            }
        >
            <form className="grid gap-5" onSubmit={submit}>
                <Field label="Correo electrónico" htmlFor="email" error={errors.email}>
                    <Input id="email" type="email" autoComplete="email" className="bg-muted h-11" value={data.email} readOnly />
                </Field>
                {errors.email && (
                    <p className="-mt-3 text-sm">
                        <TextLink
                            href={route('password.request', { email: data.email, ...(club ? { club: club.slug } : {}) })}
                            className="font-semibold"
                        >
                            Pedir un enlace nuevo
                        </TextLink>
                    </p>
                )}
                <Field label="Nueva contraseña" htmlFor="password" error={errors.password}>
                    <Input
                        id="password"
                        type="password"
                        autoComplete="new-password"
                        className="h-11"
                        value={data.password}
                        autoFocus
                        onChange={(e) => setData('password', e.target.value)}
                        placeholder="Mínimo 8 caracteres"
                    />
                </Field>
                <Field label="Repite la contraseña" htmlFor="password_confirmation" error={errors.password_confirmation}>
                    <Input
                        id="password_confirmation"
                        type="password"
                        autoComplete="new-password"
                        className="h-11"
                        value={data.password_confirmation}
                        onChange={(e) => setData('password_confirmation', e.target.value)}
                        placeholder="Confírmala"
                    />
                </Field>
                <Button type="submit" size="lg" className="mt-2 h-11 w-full font-semibold" disabled={processing}>
                    {processing && <LoaderCircle className="size-4 animate-spin" />}
                    {invitation ? 'Crear mi clave' : 'Guardar contraseña'}
                </Button>
            </form>
        </AuthLayout>
    );
}
