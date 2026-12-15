import { Field } from '@/components/padel/field';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AuthLayout from '@/layouts/auth-layout';
import { useForm } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { FormEventHandler } from 'react';

type LoginForm = {
    email: string;
    password: string;
    remember: boolean;
};

export default function Login({
    status,
    canResetPassword,
    volver,
    club,
}: {
    status?: string;
    canResetPassword: boolean;
    volver?: string | null;
    club?: { slug: string } | null;
}) {
    const { data, setData, post, processing, errors, reset } = useForm<LoginForm>({
        email: '',
        password: '',
        remember: false,
    });

    // «Volver» y el club viajan a recuperar contraseña y a crear cuenta, para no perder el contexto.
    const back = { ...(volver ? { volver } : {}), ...(club ? { club: club.slug } : {}) };

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('login'), { onFinish: () => reset('password') });
    };

    return (
        <AuthLayout title="Ingresa a tu cuenta" description="Usa tu correo y contraseña para continuar.">
            {status && (
                <div className="mb-6 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">{status}</div>
            )}

            <form className="grid gap-5" onSubmit={submit}>
                <Field label="Correo electrónico" htmlFor="email" error={errors.email}>
                    <Input
                        id="email"
                        type="email"
                        required
                        autoFocus
                        tabIndex={1}
                        autoComplete="email"
                        className="h-11"
                        value={data.email}
                        onChange={(e) => setData('email', e.target.value)}
                        placeholder="nombre@correo.cl"
                    />
                </Field>

                <Field
                    label={
                        <span className="flex w-full items-center">
                            Contraseña
                            {canResetPassword && (
                                <TextLink
                                    href={route('password.request', back)}
                                    className="text-muted-foreground ml-auto text-xs font-normal"
                                    tabIndex={5}
                                >
                                    ¿Olvidaste tu contraseña?
                                </TextLink>
                            )}
                        </span>
                    }
                    htmlFor="password"
                    error={errors.password}
                >
                    <Input
                        id="password"
                        type="password"
                        required
                        tabIndex={2}
                        autoComplete="current-password"
                        className="h-11"
                        value={data.password}
                        onChange={(e) => setData('password', e.target.value)}
                        placeholder="Tu contraseña"
                    />
                </Field>

                <div className="flex items-center gap-3">
                    <Checkbox id="remember" tabIndex={3} checked={data.remember} onCheckedChange={(v) => setData('remember', v === true)} />
                    <Label htmlFor="remember" className="font-normal">
                        Mantener la sesión iniciada
                    </Label>
                </div>

                <Button type="submit" size="lg" className="mt-2 h-11 w-full font-semibold" tabIndex={4} disabled={processing}>
                    {processing && <LoaderCircle className="size-4 animate-spin" />}
                    Ingresar
                </Button>
            </form>

            <p className="text-muted-foreground mt-8 text-center text-sm">
                ¿Aún no tienes cuenta?{' '}
                <TextLink href={route('register', back)} tabIndex={6} className="font-semibold">
                    Crea una gratis
                </TextLink>
            </p>
        </AuthLayout>
    );
}
