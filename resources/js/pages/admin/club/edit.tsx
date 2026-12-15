import { SwitchRow } from '@/components/club-admin/common';
import { ClubLogo } from '@/components/padel/club-logo';
import { Field } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import AdminLayout from '@/layouts/admin-layout';
import { cn } from '@/lib/utils';
import type { SharedData } from '@/types';
import { useForm, usePage } from '@inertiajs/react';
import { Building2, CalendarCheck, Check, Copy, ExternalLink, ImagePlus, MapPin, Medal, Palette, Phone, Save, ScrollText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

type ClubForm = {
    name: string;
    description: string | null;
    primary_color: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    website: string | null;
    instagram: string | null;
    facebook: string | null;
    tiktok: string | null;
    address: string | null;
    commune: string | null;
    city: string | null;
    region: string | null;
    maps_url: string | null;
    regulations: string | null;
    online_booking_enabled: boolean;
};

type TextKey = Exclude<keyof ClubForm, 'online_booking_enabled'>;
type Settings = Record<string, number>;
type Rules = Record<string, Record<string, number>>;
type FormShape = Record<TextKey, string> & {
    online_booking_enabled: boolean;
    settings: Settings;
    ranking_rules: Rules;
    logo: File | null;
    cover: File | null;
};

interface Props {
    form: ClubForm;
    logo: string | null;
    cover: string | null;
    settings: Settings;
    ranking_rules: Rules | [];
    public_url: string;
}

/** Explicación de cada política (claves de Club::DEFAULT_SETTINGS). */
const SETTING_INFO: Record<string, { label: string; help: string; unit: string; group: 'reservas' | 'cancelaciones' | 'otros' }> = {
    max_advance_days: {
        label: 'Anticipación máxima',
        help: 'Con cuántos días de anticipación puede reservar un jugador.',
        unit: 'días',
        group: 'reservas',
    },
    member_max_advance_days: {
        label: 'Anticipación para socios',
        help: 'Los socios suelen poder reservar antes que el resto.',
        unit: 'días',
        group: 'reservas',
    },
    max_active_reservations: {
        label: 'Reservas activas por jugador',
        help: 'Cuántas reservas futuras puede tener a la vez. 0 = sin límite.',
        unit: 'reservas',
        group: 'reservas',
    },
    slot_minutes: {
        label: 'Intervalo de la grilla',
        help: 'Cada cuántos minutos se puede empezar una reserva (ej.: 30 → 18:00, 18:30…).',
        unit: 'min',
        group: 'reservas',
    },
    buffer_minutes: {
        label: 'Margen entre reservas',
        help: 'Minutos libres que quedan entre una reserva y la siguiente.',
        unit: 'min',
        group: 'reservas',
    },
    free_cancel_hours: {
        label: 'Cancelación sin cargo',
        help: 'Hasta cuántas horas antes se puede cancelar sin pagar.',
        unit: 'horas',
        group: 'cancelaciones',
    },
    late_cancel_charge_percent: {
        label: 'Cargo por cancelación tardía',
        help: 'Porcentaje del valor que se cobra si cancela fuera de plazo.',
        unit: '%',
        group: 'cancelaciones',
    },
    reminder_hours: { label: 'Recordatorio', help: 'Cuántas horas antes se envía el recordatorio de la reserva.', unit: 'horas', group: 'otros' },
    min_staff_on_duty: {
        label: 'Personal mínimo en turno',
        help: 'Cuántas personas deben estar trabajando a la vez para considerar cubierto el horario.',
        unit: 'personas',
        group: 'otros',
    },
    ranking_validity_months: {
        label: 'Vigencia de los puntos',
        help: 'Meses que duran los puntos del ranking antes de vencer.',
        unit: 'meses',
        group: 'otros',
    },
};

const GROUP_TITLES = { reservas: 'Reservas', cancelaciones: 'Cancelaciones', otros: 'Avisos, personal y ranking' };

const RANKING_DEFAULTS: Rules = {
    tournament: { champion: 100, finalist: 60, semifinal: 36, quarterfinal: 20, round_of_16: 14, group: 10, participation: 5 },
    americano: { champion: 50, finalist: 30, semifinal: 18, quarterfinal: 10, round_of_16: 7, group: 5, participation: 3 },
};
const STAGES: [string, string][] = [
    ['champion', 'Campeón'],
    ['finalist', 'Finalista'],
    ['semifinal', 'Semifinal'],
    ['quarterfinal', 'Cuartos de final'],
    ['round_of_16', 'Octavos de final'],
    ['group', 'Fase de grupos'],
    ['participation', 'Participación'],
];
const RULE_TYPES: [string, string][] = [
    ['tournament', 'Torneos y ligas'],
    ['americano', 'Americanos'],
];

const SWATCHES = ['#0f766e', '#2563eb', '#1e3a8a', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0f172a'];

export default function ClubEdit({ form: initial, logo, cover, settings, ranking_rules, public_url }: Props) {
    const rules = useMemo(() => {
        const r = Array.isArray(ranking_rules) ? {} : ranking_rules;
        const out: Rules = {};
        for (const [type] of RULE_TYPES) out[type] = { ...RANKING_DEFAULTS[type], ...(r[type] ?? {}) };
        return out;
    }, [ranking_rules]);

    const form = useForm<FormShape>({
        ...(Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, v ?? ''])) as Record<TextKey, string>),
        primary_color: initial.primary_color || '#0f766e',
        online_booking_enabled: initial.online_booking_enabled,
        settings: { ...settings },
        ranking_rules: rules,
        logo: null,
        cover: null,
    });

    const logoPreview = useObjectUrl(form.data.logo) ?? logo;
    const coverPreview = useObjectUrl(form.data.cover) ?? cover;
    const color = /^#[0-9a-fA-F]{6}$/.test(form.data.primary_color) ? form.data.primary_color : '#0f766e';
    const [copied, setCopied] = useState(false);

    const text = (k: TextKey) => ({
        value: form.data[k] ?? '',
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => form.setData(k, e.target.value),
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(route('admin.club.update'), {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => form.setData((d) => ({ ...d, logo: null, cover: null })),
        });
    };

    const err = form.errors as Record<string, string | undefined>;
    const club_edition = usePage<SharedData>().props.club?.edition;

    return (
        <AdminLayout title="Datos del club">
            <form onSubmit={submit}>
                <PageHeader
                    eyebrow="Club"
                    title="Datos del club"
                    description="Tu ficha pública, las reglas de reserva y la tabla de puntos del ranking."
                    actions={
                        <>
                            <Button type="button" variant="outline" asChild>
                                <a href={public_url} target="_blank" rel="noreferrer">
                                    <ExternalLink /> Ver sitio
                                </a>
                            </Button>
                            <Button type="submit" disabled={form.processing}>
                                <Save /> Guardar cambios
                            </Button>
                        </>
                    }
                />

                {/* Vista previa */}
                <div className="bg-card mt-6 overflow-hidden rounded-3xl border shadow-xs">
                    <label
                        className="group relative block h-40 cursor-pointer overflow-hidden sm:h-52"
                        style={{ background: coverPreview ? undefined : `linear-gradient(135deg, ${color}, var(--court))` }}
                    >
                        {coverPreview && <img src={coverPreview} alt="Portada" className="absolute inset-0 size-full object-cover" />}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                        <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition group-hover:bg-black/60">
                            <ImagePlus className="size-3.5" /> Cambiar portada
                        </span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => form.setData('cover', e.target.files?.[0] ?? null)} />
                    </label>
                    <div className="relative flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end">
                        <label className="group relative -mt-12 w-fit cursor-pointer">
                            <ClubLogo
                                name={form.data.name || 'Club'}
                                logo={logoPreview}
                                color={color}
                                className="border-card size-24 rounded-2xl border-4 text-2xl shadow-md"
                            />
                            <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50 text-white opacity-0 transition group-hover:opacity-100">
                                <ImagePlus className="size-5" />
                            </span>
                            <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => form.setData('logo', e.target.files?.[0] ?? null)}
                            />
                        </label>
                        <div className="min-w-0 flex-1">
                            <div className="font-display truncate text-2xl font-bold">{form.data.name || 'Nombre del club'}</div>
                            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                                <span className="truncate">{public_url}</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        navigator.clipboard?.writeText(public_url);
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 1500);
                                    }}
                                    className="text-primary inline-flex items-center gap-1 text-xs font-semibold"
                                >
                                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? 'Copiado' : 'Copiar enlace'}
                                </button>
                            </div>
                        </div>
                        <span
                            className="inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold text-white shadow-sm"
                            style={{ background: color }}
                        >
                            Reservar cancha
                        </span>
                    </div>
                    {(err.logo || err.cover) && <div className="text-destructive px-5 pb-4 text-sm">{err.logo ?? err.cover}</div>}
                </div>

                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                    <Card icon={Building2} title="Identidad">
                        <Field label="Nombre del club" error={err.name}>
                            <Input {...text('name')} />
                        </Field>
                        <Field label="Descripción" hint="Aparece en la portada de tu sitio." error={err.description}>
                            <Textarea rows={3} {...text('description')} />
                        </Field>
                        <Field
                            label={
                                <span className="flex items-center gap-1.5">
                                    <Palette className="size-3.5" /> Color de marca
                                </span>
                            }
                            error={err.primary_color}
                        >
                            <div className="flex flex-wrap items-center gap-2">
                                {SWATCHES.map((c) => (
                                    <button
                                        type="button"
                                        key={c}
                                        onClick={() => form.setData('primary_color', c)}
                                        className={cn(
                                            'ring-offset-background size-8 rounded-full ring-offset-2 transition',
                                            color.toLowerCase() === c ? 'ring-foreground ring-2' : 'hover:scale-110',
                                        )}
                                        style={{ background: c }}
                                        aria-label={c}
                                    />
                                ))}
                                <label className="relative flex h-8 cursor-pointer items-center gap-2 rounded-full border pr-3 pl-1">
                                    <span className="size-6 rounded-full" style={{ background: color }} />
                                    <span className="font-mono text-xs">{color}</span>
                                    <input
                                        type="color"
                                        value={color}
                                        onChange={(e) => form.setData('primary_color', e.target.value)}
                                        className="absolute inset-0 cursor-pointer opacity-0"
                                    />
                                </label>
                            </div>
                        </Field>
                        <SwitchRow
                            label="Reservas en línea"
                            hint={
                                form.data.online_booking_enabled
                                    ? 'Los jugadores pueden reservar desde el sitio.'
                                    : 'Solo el personal puede crear reservas.'
                            }
                            checked={form.data.online_booking_enabled}
                            onChange={(v) => form.setData('online_booking_enabled', v)}
                        />
                    </Card>

                    <Card icon={Phone} title="Contacto y redes">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Teléfono" error={err.phone}>
                                <Input {...text('phone')} placeholder="+56 2 2345 6789" />
                            </Field>
                            <Field label="WhatsApp" error={err.whatsapp}>
                                <Input {...text('whatsapp')} placeholder="+56 9 1234 5678" />
                            </Field>
                            <Field label="Correo" error={err.email}>
                                <Input type="email" {...text('email')} />
                            </Field>
                            <Field label="Sitio web" error={err.website}>
                                <Input {...text('website')} placeholder="www.miclub.cl" />
                            </Field>
                            <Field label="Instagram" error={err.instagram}>
                                <Input {...text('instagram')} placeholder="@miclub" />
                            </Field>
                            <Field label="Facebook" error={err.facebook}>
                                <Input {...text('facebook')} />
                            </Field>
                            <Field label="TikTok" error={err.tiktok}>
                                <Input {...text('tiktok')} placeholder="@miclub" />
                            </Field>
                        </div>
                    </Card>

                    <Card icon={MapPin} title="Dirección">
                        <Field label="Dirección" error={err.address}>
                            <Input {...text('address')} placeholder="Av. Siempre Viva 123" />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <Field label="Comuna" error={err.commune}>
                                <Input {...text('commune')} />
                            </Field>
                            <Field label="Ciudad" error={err.city}>
                                <Input {...text('city')} />
                            </Field>
                            <Field label="Región" error={err.region}>
                                <Input {...text('region')} />
                            </Field>
                        </div>
                        <Field label="Enlace de Google Maps" error={err.maps_url}>
                            <Input {...text('maps_url')} placeholder="https://maps.app.goo.gl/…" />
                        </Field>
                    </Card>

                    <Card icon={ScrollText} title="Reglamento">
                        <Field hint="Los jugadores lo ven en el sitio y al reservar." error={err.regulations}>
                            <Textarea
                                rows={9}
                                {...text('regulations')}
                                placeholder="Uso obligatorio de zapatillas de pádel, puntualidad, convivencia…"
                            />
                        </Field>
                    </Card>
                </div>

                {/* Políticas (un club «Solo torneos» no tiene reservas) */}
                {club_edition !== 'tournaments' && (
                    <Card icon={CalendarCheck} title="Políticas de reserva" className="mt-6">
                        <div className="grid gap-6 lg:grid-cols-3">
                            {(Object.keys(GROUP_TITLES) as (keyof typeof GROUP_TITLES)[]).map((g) => (
                                <div key={g}>
                                    <div className="text-muted-foreground mb-3 text-xs font-bold tracking-wider uppercase">{GROUP_TITLES[g]}</div>
                                    <div className="space-y-4">
                                        {Object.keys(form.data.settings)
                                            .filter((k) => (SETTING_INFO[k]?.group ?? 'otros') === g)
                                            .map((k) => {
                                                const info = SETTING_INFO[k] ?? { label: k, help: '', unit: '' };
                                                return (
                                                    <Field key={k} label={info.label} hint={info.help} error={err[`settings.${k}`]}>
                                                        <div className="relative">
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                max={1000}
                                                                value={form.data.settings[k]}
                                                                onChange={(e) =>
                                                                    form.setData('settings', {
                                                                        ...form.data.settings,
                                                                        [k]: e.target.value === '' ? 0 : Number(e.target.value),
                                                                    })
                                                                }
                                                                className="pr-20"
                                                            />
                                                            <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                                                                {info.unit}
                                                            </span>
                                                        </div>
                                                    </Field>
                                                );
                                            })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* Ranking */}
                <Card icon={Medal} title="Puntos del ranking" className="mt-6">
                    <p className="text-muted-foreground -mt-2 mb-4 text-sm">
                        Puntos que recibe cada jugador según hasta dónde llegó. Se aplican a los torneos que otorgan ranking.
                    </p>
                    <div className="overflow-x-auto">
                        <table className="tabular w-full min-w-[420px] text-sm">
                            <thead>
                                <tr className="text-muted-foreground border-b text-left text-[11px] tracking-wide uppercase">
                                    <th className="py-2 pr-3">Fase alcanzada</th>
                                    {RULE_TYPES.map(([t, l]) => (
                                        <th key={t} className="w-36 px-2 py-2 text-center">
                                            {l}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {STAGES.map(([stage, label], i) => (
                                    <tr key={stage}>
                                        <td className="py-2 pr-3">
                                            <span className="flex items-center gap-2 font-medium">
                                                <span
                                                    className={cn(
                                                        'flex size-6 items-center justify-center rounded-full text-[11px] font-bold',
                                                        i === 0 ? 'bg-ball text-ball-foreground' : 'bg-muted text-muted-foreground',
                                                    )}
                                                >
                                                    {i + 1}
                                                </span>
                                                {label}
                                            </span>
                                        </td>
                                        {RULE_TYPES.map(([t]) => (
                                            <td key={t} className="px-2 py-2">
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    value={form.data.ranking_rules[t]?.[stage] ?? 0}
                                                    onChange={(e) =>
                                                        form.setData('ranking_rules', {
                                                            ...form.data.ranking_rules,
                                                            [t]: {
                                                                ...form.data.ranking_rules[t],
                                                                [stage]: e.target.value === '' ? 0 : Number(e.target.value),
                                                            },
                                                        })
                                                    }
                                                    className="h-9 text-center"
                                                />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>

                <div className="sticky bottom-4 z-10 mt-6 flex justify-end">
                    <Button type="submit" size="lg" disabled={form.processing} className="shadow-lg">
                        <Save /> Guardar cambios
                    </Button>
                </div>
            </form>
        </AdminLayout>
    );
}

function Card({
    icon: Icon,
    title,
    children,
    className,
}: {
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <section className={cn('bg-card rounded-2xl border p-5', className)}>
            <h2 className="mb-4 flex items-center gap-2 font-bold">
                <span className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg">
                    <Icon className="size-4" />
                </span>
                {title}
            </h2>
            <div className="grid gap-4">{children}</div>
        </section>
    );
}

function useObjectUrl(file: File | null) {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!file) {
            setUrl(null);
            return;
        }
        const u = URL.createObjectURL(file);
        setUrl(u);
        return () => URL.revokeObjectURL(u);
    }, [file]);
    return url;
}
