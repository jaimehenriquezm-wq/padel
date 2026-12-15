import { ClubLogo } from '@/components/padel/club-logo';
import { EnumBadge } from '@/components/padel/enum-badge';
import { Field, MoneyInput, NativeSelect } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import PlatformLayout from '@/layouts/platform-layout';
import { addDaysIso, clp, dateLabel, initials, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    Building2,
    CreditCard,
    ExternalLink,
    ImagePlus,
    KeyRound,
    LoaderCircle,
    type LucideIcon,
    MapPin,
    Phone,
    Receipt,
    Save,
    Share2,
    ShieldCheck,
    UserPlus,
    UserRound,
} from 'lucide-react';
import { FormEventHandler, useEffect, useMemo, useState } from 'react';

type ClubRecord = {
    id: number;
    name: string;
    slug: string;
    legal_name: string | null;
    rut: string | null;
    primary_color: string | null;
    description: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    admin_email: string | null;
    website: string | null;
    instagram: string | null;
    facebook: string | null;
    tiktok: string | null;
    address: string | null;
    commune: string | null;
    city: string | null;
    region: string | null;
    maps_url: string | null;
    status: string;
    edition: string;
    plan: string | null;
    billing_cycle: 'monthly' | 'annual';
    plan_price: number;
    trial_ends_on: string | null;
    paid_until: string | null;
    billing_notes: string | null;
    logo_url: string | null;
    has_flow: boolean;
};

type SubscriptionPaymentRow = {
    id: number;
    cycle: 'monthly' | 'annual';
    period_start: string;
    period_end: string;
    amount: number;
    method: string;
    paid_on: string;
    notes: string | null;
};

type StaffRow = { id: number; name: string; email: string | null; roles: string[] };

interface Props {
    club: ClubRecord | null;
    statuses: Record<string, string>;
    editions: { value: string; label: string; description: string }[];
    payments?: SubscriptionPaymentRow[];
    staff?: StaffRow[];
}

type ClubForm = {
    name: string;
    slug: string;
    legal_name: string;
    rut: string;
    primary_color: string;
    description: string;
    phone: string;
    whatsapp: string;
    email: string;
    admin_email: string;
    website: string;
    instagram: string;
    facebook: string;
    tiktok: string;
    address: string;
    commune: string;
    city: string;
    region: string;
    maps_url: string;
    status: string;
    edition: string;
    plan: string;
    billing_cycle: 'monthly' | 'annual';
    plan_price: number | '';
    trial_ends_on: string;
    billing_notes: string;
    logo: File | null;
    owner_name: string;
    owner_email: string;
    owner_password: string;
    _method?: string;
};

const methods: Record<string, string> = { transfer: 'Transferencia', flow: 'Flow', card: 'Tarjeta', cash: 'Efectivo', other: 'Otro' };
const roleLabels: Record<string, string> = { dueno: 'Dueño', admin: 'Encargado' };

/** Fecha ISO (o datetime serializado) → YYYY-MM-DD */
const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : '');
const longDate = (v: string) => dateLabel(day(v), { day: 'numeric', month: 'short', year: 'numeric' });

function slugify(s: string) {
    return s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}

export default function ClubFormPage({ club, statuses, editions, payments = [], staff = [] }: Props) {
    const editing = club !== null;
    const [slugTouched, setSlugTouched] = useState(editing);
    const [preview, setPreview] = useState<string | null>(club?.logo_url ?? null);

    const { data, setData, post, processing, errors, transform } = useForm<ClubForm>({
        name: club?.name ?? '',
        slug: club?.slug ?? '',
        legal_name: club?.legal_name ?? '',
        rut: club?.rut ?? '',
        primary_color: club?.primary_color ?? '#0f766e',
        description: club?.description ?? '',
        phone: club?.phone ?? '',
        whatsapp: club?.whatsapp ?? '',
        email: club?.email ?? '',
        admin_email: club?.admin_email ?? '',
        website: club?.website ?? '',
        instagram: club?.instagram ?? '',
        facebook: club?.facebook ?? '',
        tiktok: club?.tiktok ?? '',
        address: club?.address ?? '',
        commune: club?.commune ?? '',
        city: club?.city ?? '',
        region: club?.region ?? '',
        maps_url: club?.maps_url ?? '',
        status: club?.status ?? 'trial',
        edition: club?.edition ?? 'full',
        plan: club?.plan ?? '',
        billing_cycle: club?.billing_cycle ?? 'monthly',
        plan_price: club?.plan_price ?? '',
        trial_ends_on: day(club?.trial_ends_on),
        billing_notes: club?.billing_notes ?? '',
        logo: null,
        owner_name: '',
        owner_email: '',
        owner_password: '',
    });

    useEffect(() => {
        if (!data.logo) return;
        const url = URL.createObjectURL(data.logo);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [data.logo]);

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        if (editing) {
            // Archivos por PUT: Laravel los recibe por POST con _method.
            transform((d) => ({ ...d, _method: 'put' }));
            post(route('platform.clubs.update', club.id), { forceFormData: true, preserveScroll: true, onSuccess: () => setData('logo', null) });
        } else {
            post(route('platform.clubs.store'), { forceFormData: true });
        }
    };

    const text = (key: keyof ClubForm) => ({
        id: key,
        value: (data[key] as string) ?? '',
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setData(key, e.target.value as never),
    });

    return (
        <PlatformLayout title={editing ? club.name : 'Nuevo club'}>
            <Link
                href={route('platform.clubs.index')}
                className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-sm font-semibold"
            >
                <ArrowLeft className="size-4" /> Clubes
            </Link>
            <PageHeader
                eyebrow={editing ? 'Editar club' : 'Alta de club'}
                title={
                    <span className="flex items-center gap-3">
                        {editing && (
                            <ClubLogo name={club.name} logo={club.logo_url} color={club.primary_color} className="size-10 rounded-xl border" />
                        )}
                        {editing ? club.name : 'Nuevo club'}
                    </span>
                }
                description={
                    editing
                        ? 'Datos del club, suscripción, dueños y encargados.'
                        : 'Crea el club y su dueño. Después podrás registrar pagos y agregar encargados.'
                }
                actions={
                    editing && (
                        <>
                            <Button asChild variant="outline">
                                <a href={route('club.home', { club: club.slug })} target="_blank" rel="noreferrer">
                                    <ExternalLink /> Ver sitio
                                </a>
                            </Button>
                            <Button asChild variant="outline">
                                <a href={route('admin.dashboard', { club: club.slug })}>Panel del club</a>
                            </Button>
                        </>
                    )
                }
            />

            <div className={cn('mt-6 grid gap-6', editing && 'lg:grid-cols-[1fr_360px]')}>
                <form onSubmit={submit} className="min-w-0 space-y-6">
                    <Section icon={Building2} title="Identidad">
                        <div className="flex flex-col gap-5 sm:flex-row">
                            <label className="group bg-muted/50 text-muted-foreground hover:border-primary hover:text-primary relative flex size-28 shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed text-center text-xs transition-colors">
                                {preview ? (
                                    <>
                                        <img src={preview} alt="Logo" className="size-full bg-white object-contain p-2" />
                                        <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                                            Cambiar
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <ImagePlus className="mb-1 size-6" />
                                        Subir logo
                                    </>
                                )}
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="sr-only"
                                    onChange={(e) => setData('logo', e.target.files?.[0] ?? null)}
                                />
                            </label>
                            <div className="grid flex-1 gap-4 sm:grid-cols-2">
                                <Field label="Nombre del club" htmlFor="name" error={errors.name} className="sm:col-span-2">
                                    <Input
                                        id="name"
                                        required
                                        value={data.name}
                                        onChange={(e) => {
                                            setData((d) => ({ ...d, name: e.target.value, slug: slugTouched ? d.slug : slugify(e.target.value) }));
                                        }}
                                        placeholder="Ej.: Padelíssimo"
                                    />
                                </Field>
                                <Field
                                    label="Dirección web (slug)"
                                    htmlFor="slug"
                                    error={errors.slug}
                                    hint={`Sitio: ${data.slug || 'mi-club'}.padelea.cl`}
                                >
                                    <Input
                                        id="slug"
                                        required
                                        className="font-mono"
                                        value={data.slug}
                                        onChange={(e) => {
                                            setSlugTouched(true);
                                            setData('slug', slugify(e.target.value));
                                        }}
                                    />
                                </Field>
                                <Field label="Color de marca" htmlFor="primary_color" error={errors.primary_color}>
                                    <div className="flex gap-2">
                                        <input
                                            type="color"
                                            aria-label="Elegir color"
                                            value={/^#[0-9a-f]{6}$/i.test(data.primary_color) ? data.primary_color : '#0f766e'}
                                            onChange={(e) => setData('primary_color', e.target.value)}
                                            className="border-input bg-background h-10 w-12 shrink-0 cursor-pointer rounded-md border p-1"
                                        />
                                        <Input {...text('primary_color')} className="font-mono" maxLength={9} />
                                    </div>
                                </Field>
                            </div>
                        </div>
                        {errors.logo && <p className="text-destructive mt-2 text-sm">{errors.logo}</p>}
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                            <Field label="Razón social" htmlFor="legal_name" error={errors.legal_name}>
                                <Input {...text('legal_name')} />
                            </Field>
                            <Field label="RUT" htmlFor="rut" error={errors.rut}>
                                <Input {...text('rut')} placeholder="76.123.456-7" maxLength={12} />
                            </Field>
                            <Field label="Descripción" htmlFor="description" error={errors.description} className="sm:col-span-2">
                                <Textarea {...text('description')} rows={3} placeholder="Lo que verán los jugadores en el sitio del club." />
                            </Field>
                        </div>
                    </Section>

                    {!editing && (
                        <Section
                            icon={UserRound}
                            title="Dueño del club"
                            description="Tendrá acceso completo al panel. Si el correo ya existe, se usa esa cuenta."
                        >
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Field label="Nombre" htmlFor="owner_name" error={errors.owner_name}>
                                    <Input {...text('owner_name')} required autoComplete="off" />
                                </Field>
                                <Field label="Correo" htmlFor="owner_email" error={errors.owner_email}>
                                    <Input {...text('owner_email')} type="email" required autoComplete="off" />
                                </Field>
                                <Field
                                    label="Contraseña inicial"
                                    htmlFor="owner_password"
                                    error={errors.owner_password}
                                    hint="Opcional. Si la dejas vacía, el dueño puede crearla con «¿Olvidaste tu contraseña?»."
                                    className="sm:col-span-2"
                                >
                                    <Input {...text('owner_password')} type="text" autoComplete="new-password" placeholder="Mínimo 8 caracteres" />
                                </Field>
                            </div>
                        </Section>
                    )}

                    <Section icon={Phone} title="Contacto">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Teléfono" htmlFor="phone" error={errors.phone}>
                                <Input {...text('phone')} type="tel" placeholder="+56 2 2345 6789" />
                            </Field>
                            <Field label="WhatsApp" htmlFor="whatsapp" error={errors.whatsapp}>
                                <Input {...text('whatsapp')} type="tel" placeholder="+56 9 1234 5678" />
                            </Field>
                            <Field label="Correo público" htmlFor="email" error={errors.email}>
                                <Input {...text('email')} type="email" />
                            </Field>
                            <Field
                                label="Correo de administración"
                                htmlFor="admin_email"
                                error={errors.admin_email}
                                hint="Recibe avisos internos y cobros."
                            >
                                <Input {...text('admin_email')} type="email" />
                            </Field>
                        </div>
                    </Section>

                    <Section icon={Share2} title="Sitio y redes">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Sitio web" htmlFor="website" error={errors.website}>
                                <Input {...text('website')} placeholder="https://" />
                            </Field>
                            <Field label="Instagram" htmlFor="instagram" error={errors.instagram}>
                                <Input {...text('instagram')} placeholder="@club" />
                            </Field>
                            <Field label="Facebook" htmlFor="facebook" error={errors.facebook}>
                                <Input {...text('facebook')} />
                            </Field>
                            <Field label="TikTok" htmlFor="tiktok" error={errors.tiktok}>
                                <Input {...text('tiktok')} placeholder="@club" />
                            </Field>
                        </div>
                    </Section>

                    <Section icon={MapPin} title="Ubicación">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Dirección" htmlFor="address" error={errors.address} className="sm:col-span-2">
                                <Input {...text('address')} />
                            </Field>
                            <Field label="Comuna" htmlFor="commune" error={errors.commune}>
                                <Input {...text('commune')} />
                            </Field>
                            <Field label="Ciudad" htmlFor="city" error={errors.city}>
                                <Input {...text('city')} />
                            </Field>
                            <Field label="Región" htmlFor="region" error={errors.region}>
                                <Input {...text('region')} />
                            </Field>
                            <Field label="Enlace de Google Maps" htmlFor="maps_url" error={errors.maps_url}>
                                <Input {...text('maps_url')} placeholder="https://maps.app.goo.gl/…" />
                            </Field>
                        </div>
                    </Section>

                    <Section icon={Receipt} title="Plan y estado">
                        <Field label="Modalidad" error={errors.edition} className="mb-4">
                            <div className="grid gap-2 sm:grid-cols-2">
                                {editions.map((e) => (
                                    <button
                                        key={e.value}
                                        type="button"
                                        onClick={() => setData('edition', e.value)}
                                        className={cn(
                                            'rounded-xl border p-3 text-left transition',
                                            data.edition === e.value ? 'border-primary bg-primary/5 ring-primary/30 ring-2' : 'hover:bg-accent',
                                        )}
                                    >
                                        <span className="block text-sm font-semibold">{e.label}</span>
                                        <span className="text-muted-foreground mt-0.5 block text-xs">{e.description}</span>
                                    </button>
                                ))}
                            </div>
                        </Field>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Estado" htmlFor="status" error={errors.status}>
                                <NativeSelect id="status" value={data.status} onChange={(e) => setData('status', e.target.value)}>
                                    {Object.entries(statuses).map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                            <Field label="Nombre del plan" htmlFor="plan" error={errors.plan}>
                                <Input {...text('plan')} placeholder="Ej.: Club 4 canchas" />
                            </Field>
                            <Field label="Ciclo de cobro" error={errors.billing_cycle}>
                                <Segmented
                                    value={data.billing_cycle}
                                    onChange={(v) => setData('billing_cycle', v as ClubForm['billing_cycle'])}
                                    options={[
                                        { value: 'monthly', label: 'Mensual' },
                                        { value: 'annual', label: 'Anual' },
                                    ]}
                                />
                            </Field>
                            <Field
                                label={data.billing_cycle === 'annual' ? 'Precio anual' : 'Precio mensual'}
                                htmlFor="plan_price"
                                error={errors.plan_price}
                            >
                                <MoneyInput id="plan_price" value={data.plan_price} onChange={(v) => setData('plan_price', v)} />
                            </Field>
                            <Field label="Fin del período de prueba" htmlFor="trial_ends_on" error={errors.trial_ends_on}>
                                <Input {...text('trial_ends_on')} type="date" />
                            </Field>
                            <Field label="Notas de cobro" htmlFor="billing_notes" error={errors.billing_notes} className="sm:col-span-2">
                                <Textarea {...text('billing_notes')} rows={2} placeholder="Condiciones especiales, contacto de pago, etc." />
                            </Field>
                        </div>
                    </Section>

                    <Section icon={KeyRound} title="Pagos en línea con Flow" badge="Próximamente" muted>
                        <p className="text-muted-foreground text-sm">
                            Cada club cobrará en su propia cuenta de Flow. Esta configuración estará disponible en la fase 2.
                            {editing && club.has_flow && ' Este club ya tiene llaves guardadas.'}
                        </p>
                        <div className="mt-4 grid gap-4 opacity-60 sm:grid-cols-2">
                            <Field label="API key">
                                <Input disabled placeholder="••••••••" />
                            </Field>
                            <Field label="Secret key">
                                <Input disabled placeholder="••••••••" />
                            </Field>
                        </div>
                    </Section>

                    <div className="bg-background/90 sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-3 border-t px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
                        {Object.keys(errors).length > 0 && <span className="text-destructive mr-auto text-sm">Revisa los campos marcados.</span>}
                        <Button asChild variant="ghost">
                            <Link href={route('platform.clubs.index')}>Cancelar</Link>
                        </Button>
                        <Button type="submit" disabled={processing}>
                            {processing ? <LoaderCircle className="animate-spin" /> : <Save />}
                            {editing ? 'Guardar cambios' : 'Crear club'}
                        </Button>
                    </div>
                </form>

                {editing && (
                    <aside className="space-y-6">
                        <SubscriptionPanel club={club} payments={payments} />
                        <StaffPanel club={club} staff={staff} />
                    </aside>
                )}
            </div>
        </PlatformLayout>
    );
}

function Section({
    icon: Icon,
    title,
    description,
    badge,
    muted,
    children,
}: {
    icon: LucideIcon;
    title: string;
    description?: string;
    badge?: string;
    muted?: boolean;
    children: React.ReactNode;
}) {
    return (
        <section className={cn('bg-card rounded-2xl border p-5 shadow-xs sm:p-6', muted && 'bg-muted/30 shadow-none')}>
            <div className="mb-5 flex items-start gap-3">
                <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-xl">
                    <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 className="flex items-center gap-2 text-base font-bold">
                        {title}
                        {badge && <EnumBadge tone="ball">{badge}</EnumBadge>}
                    </h2>
                    {description && <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>}
                </div>
            </div>
            {children}
        </section>
    );
}

function Segmented({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
    return (
        <div className="bg-muted grid h-10 auto-cols-fr grid-flow-col gap-1 rounded-md p-1">
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    onClick={() => onChange(o.value)}
                    className={cn(
                        'rounded text-sm font-semibold transition-colors',
                        value === o.value ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

/** Suscripción: estado de pago, registrar un pago y su historial. */
function SubscriptionPanel({ club, payments }: { club: ClubRecord; payments: SubscriptionPaymentRow[] }) {
    const paidUntil = day(club.paid_until);
    const overdue = paidUntil !== '' && paidUntil < todayIso();

    const { data, setData, post, processing, errors, reset } = useForm({
        cycle: club.billing_cycle ?? 'monthly',
        amount: (club.plan_price || '') as number | '',
        method: 'transfer',
        paid_on: todayIso(),
        notes: '',
    });

    // Período que cubrirá este pago (misma regla que el servidor).
    const period = useMemo(() => {
        const start = paidUntil && paidUntil > todayIso() ? addDaysIso(paidUntil, 1) : todayIso();
        const d = new Date(start + 'T12:00:00');
        if (data.cycle === 'annual') d.setFullYear(d.getFullYear() + 1);
        else d.setMonth(d.getMonth() + 1);
        d.setDate(d.getDate() - 1);
        return { start, end: iso(d) };
    }, [paidUntil, data.cycle]);

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('platform.clubs.payment', club.id), { preserveScroll: true, onSuccess: () => reset('notes') });
    };

    return (
        <section className="bg-card overflow-hidden rounded-2xl border shadow-xs">
            <div className={cn('p-5', overdue ? 'bg-rose-500/10' : paidUntil ? 'bg-emerald-500/10' : 'bg-muted/60')}>
                <div className="text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
                    <CreditCard className="size-3.5" /> Suscripción
                </div>
                <div className={cn('font-display mt-1 text-xl font-bold', overdue && 'text-rose-700 dark:text-rose-300')}>
                    {paidUntil ? (overdue ? `Vencida el ${longDate(paidUntil)}` : `Pagada hasta el ${longDate(paidUntil)}`) : 'Sin pagos registrados'}
                </div>
                <div className="text-muted-foreground mt-0.5 text-sm">
                    {club.plan_price ? `${clp(club.plan_price)} ${club.billing_cycle === 'annual' ? 'al año' : 'al mes'}` : 'Sin precio definido'}
                </div>
            </div>

            <form onSubmit={submit} className="grid gap-3 border-t p-5">
                <h3 className="text-sm font-bold">Registrar pago</h3>
                <Segmented
                    value={data.cycle}
                    onChange={(v) => setData('cycle', v as 'monthly' | 'annual')}
                    options={[
                        { value: 'monthly', label: 'Mensual' },
                        { value: 'annual', label: 'Anual' },
                    ]}
                />
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Monto" error={errors.amount}>
                        <MoneyInput value={data.amount} onChange={(v) => setData('amount', v)} required />
                    </Field>
                    <Field label="Fecha de pago" error={errors.paid_on}>
                        <Input type="date" value={data.paid_on} onChange={(e) => setData('paid_on', e.target.value)} required />
                    </Field>
                </div>
                <Field label="Medio" error={errors.method}>
                    <NativeSelect value={data.method} onChange={(e) => setData('method', e.target.value)}>
                        {Object.entries(methods).map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </NativeSelect>
                </Field>
                <Field error={errors.notes}>
                    <Input
                        value={data.notes}
                        onChange={(e) => setData('notes', e.target.value)}
                        placeholder="Nota (opcional): n.º de transferencia, etc."
                    />
                </Field>
                <div className="bg-muted text-muted-foreground rounded-lg px-3 py-2 text-xs">
                    Cubre del <strong className="text-foreground">{longDate(period.start)}</strong> al{' '}
                    <strong className="text-foreground">{longDate(period.end)}</strong> y deja el club activo.
                </div>
                <Button type="submit" disabled={processing || !data.amount}>
                    {processing && <LoaderCircle className="animate-spin" />}
                    Registrar pago
                </Button>
            </form>

            {payments.length > 0 && (
                <div className="border-t">
                    <h3 className="px-5 pt-4 text-sm font-bold">Historial</h3>
                    <ul className="divide-y px-5 pb-2">
                        {payments.map((p) => (
                            <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                                <div className="min-w-0">
                                    <div className="font-medium">
                                        {longDate(p.period_start)} – {longDate(p.period_end)}
                                    </div>
                                    <div className="text-muted-foreground truncate text-xs">
                                        {methods[p.method] ?? p.method} · pagado el {longDate(p.paid_on)}
                                        {p.notes && ` · ${p.notes}`}
                                    </div>
                                </div>
                                <span className="tabular shrink-0 font-semibold">{clp(p.amount)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

/** Dueños y encargados del club, y alta de uno nuevo. */
function StaffPanel({ club, staff }: { club: ClubRecord; staff: StaffRow[] }) {
    const [open, setOpen] = useState(false);
    const { data, setData, post, processing, errors, reset } = useForm({ name: '', email: '', password: '', role: 'admin' });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('platform.clubs.admin', club.id), {
            preserveScroll: true,
            onSuccess: () => {
                reset();
                setOpen(false);
            },
        });
    };

    return (
        <section className="bg-card rounded-2xl border p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold">
                    <ShieldCheck className="text-primary size-4" /> Dueños y encargados
                </h3>
                {!open && (
                    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
                        <UserPlus /> Agregar
                    </Button>
                )}
            </div>
            {staff.length === 0 ? (
                <p className="text-muted-foreground text-sm">Este club no tiene dueños ni encargados.</p>
            ) : (
                <ul className="space-y-3">
                    {staff.map((u) => (
                        <li key={u.id} className="flex items-center gap-3">
                            <span className="bg-court flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
                                {initials(u.name)}
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-semibold">{u.name}</div>
                                <div className="text-muted-foreground truncate text-xs">{u.email}</div>
                            </div>
                            <div className="flex gap-1">
                                {u.roles
                                    .filter((r) => roleLabels[r])
                                    .map((r) => (
                                        <EnumBadge key={r} tone={r === 'dueno' ? 'ball' : 'primary'}>
                                            {roleLabels[r]}
                                        </EnumBadge>
                                    ))}
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {open && (
                <form onSubmit={submit} className="bg-muted/40 mt-4 grid gap-3 rounded-xl border p-4">
                    <Field label="Nombre" error={errors.name}>
                        <Input value={data.name} onChange={(e) => setData('name', e.target.value)} required />
                    </Field>
                    <Field label="Correo" error={errors.email}>
                        <Input type="email" value={data.email} onChange={(e) => setData('email', e.target.value)} required />
                    </Field>
                    <Field label="Contraseña inicial" error={errors.password} hint="Opcional; solo se usa si la cuenta es nueva.">
                        <Input value={data.password} onChange={(e) => setData('password', e.target.value)} autoComplete="new-password" />
                    </Field>
                    <Field label="Rol" error={errors.role}>
                        <Segmented
                            value={data.role}
                            onChange={(v) => setData('role', v)}
                            options={[
                                { value: 'admin', label: 'Encargado' },
                                { value: 'dueno', label: 'Dueño' },
                            ]}
                        />
                    </Field>
                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                reset();
                                setOpen(false);
                            }}
                        >
                            Cancelar
                        </Button>
                        <Button type="submit" size="sm" disabled={processing}>
                            {processing && <LoaderCircle className="animate-spin" />}
                            Agregar
                        </Button>
                    </div>
                </form>
            )}
        </section>
    );
}

function iso(d: Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
