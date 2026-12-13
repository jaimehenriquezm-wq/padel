import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/layouts/auth-layout';
import { useForm } from '@inertiajs/react';
import { LoaderCircle, MailCheck } from 'lucide-react';
import { FormEventHandler } from 'react';

export default function VerifyEmail({ status }: { status?: string }) {
    const { post, processing } = useForm({});

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('verification.send'));
    };

    return (
        <AuthLayout title="Verifica tu correo" description="Te enviamos un enlace de verificación. Ábrelo desde tu bandeja de entrada para activar tu cuenta.">
            {status === 'verification-link-sent' && (
                <div className="mb-6 flex items-start gap-3 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                    <MailCheck className="mt-0.5 size-4 shrink-0" />
                    Enviamos un nuevo enlace al correo que registraste.
                </div>
            )}

            <form onSubmit={submit} className="grid gap-4 text-center">
                <Button size="lg" variant="secondary" className="h-11 w-full font-semibold" disabled={processing}>
                    {processing && <LoaderCircle className="size-4 animate-spin" />}
                    Reenviar correo de verificación
                </Button>
                <TextLink href={route('logout')} method="post" as="button" className="mx-auto text-sm text-muted-foreground">
                    Cerrar sesión
                </TextLink>
            </form>
        </AuthLayout>
    );
}
