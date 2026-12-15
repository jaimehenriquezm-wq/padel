import { Field } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AuthLayout from '@/layouts/auth-layout';
import { useForm } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { FormEventHandler } from 'react';

export default function ConfirmPassword() {
    const { data, setData, post, processing, errors, reset } = useForm({ password: '' });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('password.confirm'), { onFinish: () => reset('password') });
    };

    return (
        <AuthLayout title="Confirma tu contraseña" description="Estás entrando a una zona protegida. Confirma tu contraseña para continuar.">
            <form className="grid gap-5" onSubmit={submit}>
                <Field label="Contraseña" htmlFor="password" error={errors.password}>
                    <Input
                        id="password"
                        type="password"
                        autoComplete="current-password"
                        className="h-11"
                        value={data.password}
                        autoFocus
                        onChange={(e) => setData('password', e.target.value)}
                        placeholder="Tu contraseña"
                    />
                </Field>
                <Button size="lg" className="h-11 w-full font-semibold" disabled={processing}>
                    {processing && <LoaderCircle className="size-4 animate-spin" />}
                    Confirmar
                </Button>
                <Button type="button" variant="ghost" className="h-11 w-full" onClick={() => window.history.back()}>
                    Cancelar
                </Button>
            </form>
        </AuthLayout>
    );
}
