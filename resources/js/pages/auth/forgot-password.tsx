import { Field } from '@/components/padel/field';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AuthLayout from '@/layouts/auth-layout';
import { useForm } from '@inertiajs/react';
import { ArrowLeft, LoaderCircle, MailCheck } from 'lucide-react';
import { FormEventHandler } from 'react';

export default function ForgotPassword({ status }: { status?: string }) {
    // Correo y contexto (?club, ?volver) llegan en la URL desde «¿Olvidaste tu contraseña?» o «Pedir un enlace nuevo».
    const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    const back = Object.fromEntries(['volver', 'club'].flatMap((k) => (query.get(k) ? [[k, query.get(k) as string]] : [])));
    const { data, setData, post, processing, errors } = useForm({ email: query.get('email') ?? '' });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('password.email'));
    };

    return (
        <AuthLayout title="Recupera tu contraseña" description="Ingresa tu correo y te enviaremos un enlace para crear una nueva.">
            {status && (
                <div className="mb-6 flex items-start gap-3 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                    <MailCheck className="mt-0.5 size-4 shrink-0" />
                    {status}
                </div>
            )}

            <form className="grid gap-5" onSubmit={submit}>
                <Field label="Correo electrónico" htmlFor="email" error={errors.email}>
                    <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        className="h-11"
                        value={data.email}
                        autoFocus
                        onChange={(e) => setData('email', e.target.value)}
                        placeholder="nombre@correo.cl"
                    />
                </Field>
                <Button size="lg" className="h-11 w-full font-semibold" disabled={processing}>
                    {processing && <LoaderCircle className="size-4 animate-spin" />}
                    Enviar enlace
                </Button>
            </form>

            <TextLink
                href={route('login', back)}
                className="text-muted-foreground hover:text-foreground mt-8 flex items-center justify-center gap-1.5 text-sm no-underline"
            >
                <ArrowLeft className="size-4" /> Volver a ingresar
            </TextLink>
        </AuthLayout>
    );
}
