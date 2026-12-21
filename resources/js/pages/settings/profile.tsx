import DeleteUser from '@/components/delete-user';
import { Field } from '@/components/padel/field';
import { PlayerAvatar } from '@/components/padel/player-avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SettingsLayout, { SettingsCard } from '@/layouts/settings/layout';
import type { SharedData } from '@/types';
import { Transition } from '@headlessui/react';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import { Camera, Check, LoaderCircle, Trash2 } from 'lucide-react';
import { FormEventHandler, useRef } from 'react';

type ProfileForm = { name: string; email: string; phone: string };

export default function Profile({
    mustVerifyEmail,
    status,
    deletion_blocked,
}: {
    mustVerifyEmail: boolean;
    status?: string;
    deletion_blocked?: string | null;
}) {
    const { auth } = usePage<SharedData>().props;
    const user = auth.user;

    const { data, setData, patch, errors, processing, recentlySuccessful } = useForm<ProfileForm>({
        name: user?.name ?? '',
        email: user?.email ?? '',
        phone: user?.phone ?? '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        patch(route('profile.update'), { preserveScroll: true });
    };

    return (
        <SettingsLayout title="Mi perfil">
            <SettingsCard title="Datos personales" description="Tu nombre, correo y teléfono, tal como los ven los clubes.">
                <form onSubmit={submit} className="grid gap-5">
                    <Field label="Nombre y apellido" htmlFor="name" error={errors.name}>
                        <Input
                            id="name"
                            value={data.name}
                            onChange={(e) => setData('name', e.target.value)}
                            required
                            autoComplete="name"
                            placeholder="Nombre y apellido"
                        />
                    </Field>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <Field label="Correo electrónico" htmlFor="email" error={errors.email}>
                            <Input
                                id="email"
                                type="email"
                                value={data.email}
                                onChange={(e) => setData('email', e.target.value)}
                                required
                                autoComplete="username"
                                placeholder="nombre@correo.cl"
                            />
                        </Field>
                        <Field label="Teléfono" htmlFor="phone" error={errors.phone}>
                            <Input
                                id="phone"
                                type="tel"
                                required={!!user?.phone}
                                value={data.phone}
                                onChange={(e) => setData('phone', e.target.value)}
                                autoComplete="tel"
                                placeholder="+56 9 1234 5678"
                            />
                        </Field>
                    </div>

                    {mustVerifyEmail && user?.email_verified === false && (
                        <div className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
                            Tu correo aún no está verificado.{' '}
                            <Link href={route('verification.send')} method="post" as="button" className="font-semibold underline underline-offset-4">
                                Reenviar correo de verificación
                            </Link>
                            {status === 'verification-link-sent' && (
                                <div className="mt-1 font-medium">Te enviamos un nuevo enlace de verificación.</div>
                            )}
                        </div>
                    )}

                    <div className="flex items-center gap-4">
                        <Button disabled={processing}>
                            {processing && <LoaderCircle className="size-4 animate-spin" />}
                            Guardar cambios
                        </Button>
                        <Transition
                            show={recentlySuccessful}
                            enter="transition ease-in-out"
                            enterFrom="opacity-0"
                            leave="transition ease-in-out"
                            leaveTo="opacity-0"
                        >
                            <p className="flex items-center gap-1 text-sm text-emerald-600">
                                <Check className="size-4" /> Guardado
                            </p>
                        </Transition>
                    </div>
                </form>
            </SettingsCard>

            <PhotoCard name={user?.name ?? ''} photo={(user?.photo as string | null | undefined) ?? null} />

            {deletion_blocked ? (
                <SettingsCard title="Eliminar cuenta">
                    <p className="text-muted-foreground text-sm">{deletion_blocked}</p>
                </SettingsCard>
            ) : (
                <DeleteUser />
            )}
        </SettingsLayout>
    );
}

/** Foto de perfil: se ve en el ranking, en las fichas de torneo y en tu perfil público. */
function PhotoCard({ name, photo }: { name: string; photo: string | null }) {
    const input = useRef<HTMLInputElement>(null);
    const form = useForm<{ photo: File | null }>({ photo: null });
    const upload = (file: File | null) => {
        if (!file) return;
        form.transform(() => ({ photo: file }));
        form.post(route('profile.photo'), {
            forceFormData: true,
            preserveScroll: true,
            onFinish: () => {
                if (input.current) input.current.value = '';
            },
        });
    };
    return (
        <SettingsCard title="Foto de perfil" description="Aparece en el ranking, en los torneos y en tu perfil de jugador. Imagen de hasta 4 MB.">
            <div className="flex flex-wrap items-center gap-5">
                <PlayerAvatar name={name} photo={photo} className="size-20 text-xl" />
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={form.processing} onClick={() => input.current?.click()}>
                        {form.processing ? <LoaderCircle className="size-4 animate-spin" /> : <Camera className="size-4" />}
                        {photo ? 'Cambiar foto' : 'Subir foto'}
                    </Button>
                    {photo && (
                        <Button type="button" variant="ghost" onClick={() => router.delete(route('profile.photo.destroy'), { preserveScroll: true })}>
                            <Trash2 className="size-4" /> Quitar
                        </Button>
                    )}
                </div>
                <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0] ?? null)} />
            </div>
            {form.errors.photo && <p className="text-destructive mt-2 text-sm">{form.errors.photo}</p>}
        </SettingsCard>
    );
}
