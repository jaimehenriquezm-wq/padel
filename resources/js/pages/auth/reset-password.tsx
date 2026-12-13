import { Field } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AuthLayout from '@/layouts/auth-layout';
import { useForm } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { FormEventHandler } from 'react';

type ResetPasswordForm = {
    token: string;
    email: string;
    password: string;
    password_confirmation: string;
};

export default function ResetPassword({ token, email }: { token: string; email: string }) {
    const { data, setData, post, processing, errors, reset } = useForm<ResetPasswordForm>({
        token,
        email,
        password: '',
        password_confirmation: '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('password.store'), { onFinish: () => reset('password', 'password_confirmation') });
    };

    return (
        <AuthLayout title="Crea una nueva contraseña" description="Elige una contraseña segura que no uses en otros sitios.">
            <form className="grid gap-5" onSubmit={submit}>
                <Field label="Correo electrónico" htmlFor="email" error={errors.email}>
                    <Input id="email" type="email" autoComplete="email" className="h-11 bg-muted" value={data.email} readOnly />
                </Field>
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
                    Guardar contraseña
                </Button>
            </form>
        </AuthLayout>
    );
}
