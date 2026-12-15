import { router } from '@inertiajs/react';
import { Loader2, MailWarning } from 'lucide-react';
import { useState } from 'react';

/** Aviso para quien aún no confirma su correo: sin confirmarlo no puede reservar ni inscribirse en línea. */
export function VerifyEmailBanner({ email }: { email: string }) {
    const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
    return (
        <div className="border-b border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <MailWarning className="size-4 shrink-0" />
                <span>
                    Confirma tu correo <strong>{email}</strong> para reservar e inscribirte en línea.
                </span>
                {state === 'sent' ? (
                    <span className="font-semibold">Listo, revisa tu bandeja de entrada (y la carpeta de spam).</span>
                ) : (
                    <button
                        type="button"
                        disabled={state === 'sending'}
                        onClick={() =>
                            router.post(
                                route('verification.send'),
                                {},
                                {
                                    preserveScroll: true,
                                    preserveState: true,
                                    onStart: () => setState('sending'),
                                    onSuccess: () => setState('sent'),
                                    onError: () => setState('idle'),
                                },
                            )
                        }
                        className="inline-flex items-center gap-1 font-semibold underline underline-offset-2"
                    >
                        {state === 'sending' && <Loader2 className="size-3.5 animate-spin" />}
                        Reenviar el correo
                    </button>
                )}
            </div>
        </div>
    );
}
