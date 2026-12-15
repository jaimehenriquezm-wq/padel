import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import AuthLayout from '@/layouts/auth-layout';
import type { SharedData } from '@/types';
import { useForm, usePage } from '@inertiajs/react';
import { LoaderCircle, MailCheck } from 'lucide-react';
import { FormEventHandler } from 'react';

export default function VerifyEmail({ status }: { status?: string }) {
    const { club } = usePage<SharedData>().props;
    const { post, processing } = useForm({});
    // <a> normal: con subdominios la cuenta del club puede estar en otro host.
    const exit = club
        ? { href: route('club.account', { club: club.slug }), label: 'Ir a mi cuenta' }
        : { href: route('dashboard'), label: 'Volver al inicio' };

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('verification.send'));
    };

    return (
        <AuthLayout
            title="Verifica tu correo"
            description="Te enviamos un enlace de verificación. Ábrelo desde tu bandeja de entrada para activar tu cuenta."
        >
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
                <Button asChild size="lg" variant="outline" className="h-11 w-full font-semibold">
                    <a href={exit.href}>{exit.label}</a>
                </Button>
                <TextLink href={route('logout')} method="post" as="button" className="text-muted-foreground mx-auto text-sm">
                    Cerrar sesión
                </TextLink>
            </form>
        </AuthLayout>
    );
}
