import { CategorySelect } from '@/components/padel/category-select';
import { Field } from '@/components/padel/field';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AuthLayout from '@/layouts/auth-layout';
import type { CategoryGroup } from '@/types';
import { useForm } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { FormEventHandler } from 'react';

type RegisterForm = {
    name: string;
    email: string;
    phone: string;
    password: string;
    password_confirmation: string;
    club: string;
    category: string;
};

export default function Register({
    volver,
    club,
    ask_category = false,
    require_phone = true,
    category_groups = [],
    clubs = [],
}: {
    volver?: string | null;
    club?: { slug: string; name: string; edition?: 'full' | 'tournaments' } | null;
    ask_category?: boolean;
    require_phone?: boolean;
    category_groups?: CategoryGroup[];
    /** Solo desde la portada de Padelea: clubes para elegir. */
    clubs?: { slug: string; name: string; ask_category: boolean; require_phone: boolean; category_groups: CategoryGroup[] }[];
}) {
    const { data, setData, post, processing, errors, reset } = useForm<RegisterForm>({
        // Si hay un solo club, viene elegido.
        club: club?.slug ?? (clubs.length === 1 ? clubs[0].slug : ''),
        name: '',
        email: '',
        phone: '',
        password: '',
        password_confirmation: '',
        category: '',
    });

    const chosen = club ? null : clubs.find((c) => c.slug === data.club);
    const needsPhone = club ? require_phone : (chosen?.require_phone ?? true);
    const showCategory = club ? ask_category : !!chosen?.ask_category;

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('register'), { onFinish: () => reset('password', 'password_confirmation') });
    };

    return (
        <AuthLayout
            title="Crea tu cuenta"
            description={
                club
                    ? club.edition === 'tournaments'
                        ? `Con tu cuenta puedes inscribirte en los torneos de ${club.name}, seguir tus partidos y ver tu ranking.`
                        : `Con tu cuenta puedes reservar canchas en ${club.name}, inscribirte en sus torneos y ver tu historial.`
                    : 'Con tu cuenta puedes reservar canchas, inscribirte en torneos y ver tu historial.'
            }
        >
            <form className="grid gap-5" onSubmit={submit}>
                <Field label="Nombre y apellido" htmlFor="name" error={errors.name}>
                    <Input
                        id="name"
                        required
                        autoFocus
                        tabIndex={1}
                        autoComplete="name"
                        className="h-11"
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                        disabled={processing}
                        placeholder="Ej.: Camila Rojas"
                    />
                </Field>

                <Field label="Correo electrónico" htmlFor="email" error={errors.email}>
                    <Input
                        id="email"
                        type="email"
                        required
                        tabIndex={2}
                        autoComplete="email"
                        className="h-11"
                        value={data.email}
                        onChange={(e) => setData('email', e.target.value)}
                        disabled={processing}
                        placeholder="nombre@correo.cl"
                    />
                </Field>

                <Field
                    label={
                        needsPhone ? (
                            'Teléfono'
                        ) : (
                            <>
                                Teléfono <span className="text-muted-foreground font-normal">(opcional)</span>
                            </>
                        )
                    }
                    htmlFor="phone"
                    error={errors.phone}
                    hint={
                        club?.edition === 'tournaments'
                            ? 'Para que el club pueda avisarte de cambios en tus partidos.'
                            : 'Para que el club pueda avisarte de cambios en tus reservas.'
                    }
                >
                    <Input
                        id="phone"
                        type="tel"
                        required={needsPhone}
                        tabIndex={3}
                        autoComplete="tel"
                        className="h-11"
                        value={data.phone}
                        onChange={(e) => setData('phone', e.target.value)}
                        disabled={processing}
                        placeholder="+56 9 1234 5678"
                    />
                </Field>

                {!club && clubs.length > 0 && (
                    <Field
                        label="¿En qué club juegas?"
                        htmlFor="club"
                        error={errors.club}
                        hint="Quedas en la lista de jugadores de ese club, para inscribirte en sus torneos y aparecer en su ranking."
                    >
                        <select
                            id="club"
                            value={data.club}
                            onChange={(e) => setData('club', e.target.value)}
                            disabled={processing}
                            className="border-input bg-background h-11 w-full rounded-md border px-3 text-sm"
                        >
                            <option value="">Ninguno por ahora</option>
                            {clubs.map((c) => (
                                <option key={c.slug} value={c.slug}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                )}

                {showCategory && (
                    <Field
                        label="¿En qué categoría juegas?"
                        htmlFor="category"
                        error={errors.category}
                        hint="Sirve para inscribirte en las categorías de torneo que te corresponden. Si no sabes, el club te la asigna."
                    >
                        <CategorySelect
                            id="category"
                            value={data.category}
                            onChange={(v) => setData('category', v)}
                            disabled={processing}
                            groups={club ? category_groups : chosen?.category_groups}
                            className="h-11"
                        />
                    </Field>
                )}

                <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Contraseña" htmlFor="password" error={errors.password}>
                        <Input
                            id="password"
                            type="password"
                            required
                            tabIndex={4}
                            autoComplete="new-password"
                            className="h-11"
                            value={data.password}
                            onChange={(e) => setData('password', e.target.value)}
                            disabled={processing}
                            placeholder="Mínimo 8 caracteres"
                        />
                    </Field>
                    <Field label="Repite la contraseña" htmlFor="password_confirmation" error={errors.password_confirmation}>
                        <Input
                            id="password_confirmation"
                            type="password"
                            required
                            tabIndex={5}
                            autoComplete="new-password"
                            className="h-11"
                            value={data.password_confirmation}
                            onChange={(e) => setData('password_confirmation', e.target.value)}
                            disabled={processing}
                            placeholder="Confírmala"
                        />
                    </Field>
                </div>

                <Button type="submit" size="lg" className="mt-2 h-11 w-full font-semibold" tabIndex={6} disabled={processing}>
                    {processing && <LoaderCircle className="size-4 animate-spin" />}
                    Crear cuenta
                </Button>
            </form>

            <p className="text-muted-foreground mt-8 text-center text-sm">
                ¿Ya tienes cuenta?{' '}
                <TextLink
                    href={route('login', { ...(volver ? { volver } : {}), ...(club ? { club: club.slug } : {}) })}
                    tabIndex={7}
                    className="font-semibold"
                >
                    Ingresa aquí
                </TextLink>
            </p>
        </AuthLayout>
    );
}
