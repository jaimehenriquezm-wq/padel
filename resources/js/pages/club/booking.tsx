import { WhatsAppIcon } from '@/components/club/live';
import { EmptyState } from '@/components/padel/empty-state';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import ClubLayout from '@/layouts/club-layout';
import { useAuthLinks } from '@/lib/auth-links';
import { clp, toMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SharedData } from '@/types';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Ban,
    CalendarDays,
    CalendarX2,
    Clock,
    Info,
    Loader2,
    MailWarning,
    MapPin,
    Moon,
    Phone,
    ShieldAlert,
    Star,
    Sun,
    Sunrise,
    Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type Slot = { time: string; available: boolean; price: number | null };

interface Props {
    date: string;
    date_label: string;
    minutes: number;
    durations: number[];
    days: { date: string; dow: string; day: string; month: string }[];
    closed: boolean;
    too_far: boolean;
    enabled: boolean;
    slots: { court: { id: number; name: string; summary: string }; times: Slot[] }[];
    policies: { free_cancel_hours: number; max_active: number; max_days: number };
    sanction: string | null;
    is_member: boolean;
}

type Period = 'all' | 'morning' | 'afternoon' | 'night';
const periods: { value: Period; label: string; icon?: React.ComponentType<{ className?: string }>; test: (m: number) => boolean }[] = [
    { value: 'all', label: 'Todo el día', test: () => true },
    { value: 'morning', label: 'Mañana', icon: Sunrise, test: (m) => m < 13 * 60 },
    { value: 'afternoon', label: 'Tarde', icon: Sun, test: (m) => m >= 13 * 60 && m < 19 * 60 },
    { value: 'night', label: 'Noche', icon: Moon, test: (m) => m >= 19 * 60 },
];

export default function Booking({
    date,
    date_label,
    minutes,
    durations,
    days,
    closed,
    too_far,
    enabled,
    slots,
    policies,
    sanction,
    is_member,
}: Props) {
    const { club, auth } = usePage<SharedData>().props;
    const [loading, setLoading] = useState(false);
    const [period, setPeriod] = useState<Period>('all');
    const [pick, setPick] = useState<{ court: Props['slots'][number]['court']; slot: Slot } | null>(null);
    const dayRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        dayRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }, [date]);

    const go = (params: { fecha?: string; duracion?: number }) => {
        router.get(
            route('club.booking'),
            { fecha: params.fecha ?? date, duracion: params.duracion ?? minutes },
            { preserveState: true, preserveScroll: true, replace: true, onStart: () => setLoading(true), onFinish: () => setLoading(false) },
        );
    };

    const test = periods.find((p) => p.value === period)!.test;
    const visible = slots.map((s) => ({ ...s, times: s.times.filter((t) => test(toMinutes(t.time))) }));
    const anyFree = slots.some((s) => s.times.some((t) => t.available));
    const minPrice = Math.min(...slots.flatMap((s) => s.times.filter((t) => t.available && t.price).map((t) => t.price as number)));

    const hero = (
        <section className="bg-court-pattern text-white">
            <div className="mx-auto max-w-4xl px-4 pt-8 pb-6 sm:pt-12">
                <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Reserva tu cancha</h1>
                <p className="mt-1.5 text-sm text-white/70">Elige el día, la duración y tu horario. Pagas en el club.</p>
            </div>
        </section>
    );

    if (!enabled) {
        return (
            <ClubLayout title="Reservar" hero={hero}>
                <div className="mx-auto max-w-xl">
                    <EmptyState
                        icon={CalendarX2}
                        title="La reserva en línea no está disponible"
                        description={
                            club?.whatsapp_url || club?.phone
                                ? `Este club recibe reservas por ${club?.whatsapp_url ? 'WhatsApp' : 'teléfono'}. ¡Comunícate y te ayudamos!`
                                : 'Este club recibe reservas directamente en el club.'
                        }
                        action={
                            club?.whatsapp_url ? (
                                <Button asChild className="rounded-full bg-[#25D366] font-bold text-white hover:bg-[#1ebe5a]">
                                    <a href={club.whatsapp_url} target="_blank" rel="noreferrer">
                                        <WhatsAppIcon className="size-4" /> Reservar por WhatsApp
                                    </a>
                                </Button>
                            ) : club?.phone ? (
                                <Button asChild className="bg-club hover:bg-club/90 rounded-full font-bold text-white">
                                    <a href={`tel:${club.phone}`}>
                                        <Phone className="size-4" /> Llamar al club
                                    </a>
                                </Button>
                            ) : (
                                <Button asChild variant="outline" className="rounded-full">
                                    <Link href={route('club.home')}>Volver al inicio</Link>
                                </Button>
                            )
                        }
                    />
                </div>
            </ClubLayout>
        );
    }

    return (
        <ClubLayout title="Reservar" hero={hero}>
            <div className="mx-auto max-w-4xl">
                {sanction && (
                    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                        <ShieldAlert className="mt-0.5 size-5 shrink-0" />
                        <div className="text-sm">
                            <div className="font-bold">No puedes reservar en línea por ahora</div>
                            <p className="mt-0.5">{sanction}</p>
                            <p className="mt-1 opacity-80">Si crees que es un error, comunícate con el club.</p>
                        </div>
                    </div>
                )}

                {/* Días */}
                <div className="bg-background/90 sticky top-16 z-20 -mx-4 -mt-8 border-b px-4 pt-4 pb-3 backdrop-blur-md">
                    <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                        {days.map((d, i) => {
                            const active = d.date === date;
                            return (
                                <button
                                    key={d.date}
                                    ref={active ? dayRef : undefined}
                                    onClick={() => go({ fecha: d.date })}
                                    className={cn(
                                        'flex w-[3.6rem] shrink-0 flex-col items-center rounded-2xl py-2 transition',
                                        active
                                            ? 'bg-club shadow-club/30 text-white shadow-lg'
                                            : 'bg-card text-foreground ring-border hover:ring-club/40 ring-1',
                                    )}
                                >
                                    <span className={cn('text-[10px] font-bold uppercase', active ? 'text-white/80' : 'text-muted-foreground')}>
                                        {i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : d.dow.replace('.', '')}
                                    </span>
                                    <span className="tabular font-display text-xl leading-tight font-extrabold">{d.day}</span>
                                    <span className={cn('text-[10px] font-semibold capitalize', active ? 'text-white/80' : 'text-muted-foreground')}>
                                        {d.month.replace('.', '')}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="bg-muted inline-flex rounded-full p-1">
                            {durations.map((d) => (
                                <button
                                    key={d}
                                    onClick={() => go({ duracion: d })}
                                    className={cn(
                                        'rounded-full px-4 py-1.5 text-sm font-bold transition',
                                        d === minutes ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {d === 60 ? '1 h' : d === 90 ? '1 h 30' : d === 120 ? '2 h' : `${d} min`}
                                </button>
                            ))}
                        </div>
                        <div className="scrollbar-none flex gap-1 overflow-x-auto">
                            {periods.map((p) => (
                                <button
                                    key={p.value}
                                    onClick={() => setPeriod(p.value)}
                                    className={cn(
                                        'flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                                        period === p.value
                                            ? 'bg-court dark:bg-primary dark:text-primary-foreground text-white'
                                            : 'text-muted-foreground hover:bg-muted',
                                    )}
                                >
                                    {p.icon && <p.icon className="size-3.5" />}
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-6 mb-4 flex items-end justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                        <CalendarDays className="text-club size-5" /> {date_label}
                        {loading && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
                    </h2>
                    {anyFree && Number.isFinite(minPrice) && (
                        <span className="text-muted-foreground text-sm">
                            Desde <strong className="text-foreground">{clp(minPrice)}</strong>
                        </span>
                    )}
                </div>

                <div className={cn('transition-opacity', loading && 'opacity-50')}>
                    {closed ? (
                        <EmptyState
                            icon={Ban}
                            title="El club está cerrado este día"
                            description="Elige otra fecha para ver los horarios disponibles."
                        />
                    ) : too_far ? (
                        <EmptyState
                            icon={CalendarX2}
                            title="Aún no se abren reservas para esta fecha"
                            description={`Puedes reservar con hasta ${policies.max_days} días de anticipación${is_member ? '.' : '. Los socios tienen más días.'}`}
                        />
                    ) : slots.length === 0 ? (
                        <EmptyState icon={Clock} title="No hay canchas para esta duración" description="Prueba con otra duración." />
                    ) : !anyFree ? (
                        <EmptyState icon={Clock} title="No quedan horarios libres este día" description="Prueba con otra fecha u otra duración." />
                    ) : (
                        <div className="space-y-4">
                            {visible.map(({ court, times }) => {
                                const free = times.filter((t) => t.available).length;
                                return (
                                    <section key={court.id} className="bg-card rounded-2xl border p-4 shadow-xs sm:p-5">
                                        <div className="mb-3 flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <h3 className="font-display text-lg font-bold">{court.name}</h3>
                                                <p className="text-muted-foreground truncate text-xs">{court.summary}</p>
                                            </div>
                                            <span
                                                className={cn(
                                                    'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
                                                    free ? 'bg-club/10 text-club' : 'bg-muted text-muted-foreground',
                                                )}
                                            >
                                                {free ? `${free} libres` : 'Sin horarios'}
                                            </span>
                                        </div>
                                        {times.length === 0 ? (
                                            <p className="text-muted-foreground text-sm">Sin horarios en este tramo.</p>
                                        ) : (
                                            <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-6">
                                                {times.map((t) => (
                                                    <button
                                                        key={t.time}
                                                        disabled={!t.available || !!sanction}
                                                        onClick={() => t.available && !sanction && setPick({ court, slot: t })}
                                                        className={cn(
                                                            'flex flex-col items-center rounded-xl border py-2 transition',
                                                            t.available
                                                                ? 'border-club/30 bg-club/[0.04] hover:border-club hover:bg-club disabled:hover:bg-club/[0.04] disabled:hover:text-foreground hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-50'
                                                                : 'text-muted-foreground/50 cursor-not-allowed border-dashed',
                                                        )}
                                                    >
                                                        <span
                                                            className={cn('tabular font-display text-base font-bold', !t.available && 'line-through')}
                                                        >
                                                            {t.time}
                                                        </span>
                                                        <span className="tabular text-[11px] opacity-75">
                                                            {t.available && t.price !== null ? clp(t.price) : 'No disponible'}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="bg-muted/60 text-muted-foreground mt-6 flex items-start gap-2 rounded-2xl p-4 text-xs">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    <p>
                        La reserva se paga en el club. Puedes cancelar sin cargo hasta {policies.free_cancel_hours} horas antes desde «Mi cuenta».
                        Máximo {policies.max_active} reservas activas por jugador.
                        {is_member && ' Como socio, tienes tarifas y anticipación preferentes.'}
                    </p>
                </div>
            </div>

            <ConfirmSheet
                pick={pick}
                onClose={() => setPick(null)}
                date={date}
                dateLabel={date_label}
                minutes={minutes}
                policies={policies}
                loggedIn={!!auth.user}
                unverifiedEmail={auth.user?.email_verified === false ? (auth.user.email ?? '') : null}
                isMember={is_member}
            />
        </ClubLayout>
    );
}

function ConfirmSheet({
    pick,
    onClose,
    date,
    dateLabel,
    minutes,
    policies,
    loggedIn,
    unverifiedEmail,
    isMember,
}: {
    pick: { court: { id: number; name: string; summary: string }; slot: Slot } | null;
    onClose: () => void;
    date: string;
    dateLabel: string;
    minutes: number;
    policies: Props['policies'];
    loggedIn: boolean;
    unverifiedEmail: string | null;
    isMember: boolean;
}) {
    const form = useForm({ court_id: 0, date, time: '', minutes, notes: '' });
    const authLinks = useAuthLinks();
    const [resend, setResend] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [last, setLast] = useState(pick);
    if (pick && pick !== last) setLast(pick);
    const shown = pick ?? last;
    const end = shown ? shown.slot.time && addMinutes(shown.slot.time, minutes) : '';

    const submit = () => {
        if (!pick || unverifiedEmail !== null || !pick.slot.available) return;
        form.transform(() => ({ court_id: pick.court.id, date, time: pick.slot.time, minutes, notes: form.data.notes }));
        form.post(route('club.booking.store'), { preserveScroll: true, onSuccess: () => onClose() });
    };

    return (
        <Sheet open={!!pick} onOpenChange={(v) => !v && onClose()}>
            <SheetContent
                side="bottom"
                className="mx-auto max-h-[92vh] max-w-lg overflow-y-auto rounded-t-3xl p-0 sm:bottom-4 sm:rounded-3xl sm:border"
            >
                {shown && (
                    <>
                        <div className="bg-court-pattern rounded-t-3xl px-6 pt-6 pb-5 text-white">
                            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/25 sm:hidden" />
                            <SheetHeader className="space-y-1 text-left">
                                <SheetTitle className="font-display text-2xl font-extrabold text-white">Confirma tu reserva</SheetTitle>
                                <SheetDescription className="text-white/70">Revisa los datos antes de confirmar.</SheetDescription>
                            </SheetHeader>
                            <div className="mt-4 flex items-end justify-between gap-3">
                                <div>
                                    <div className="tabular font-display text-4xl font-extrabold">
                                        {shown.slot.time}
                                        <span className="text-xl text-white/60"> – {end}</span>
                                    </div>
                                    <div className="mt-0.5 text-sm text-white/75 first-letter:uppercase">{dateLabel}</div>
                                </div>
                                <div className="text-right">
                                    <div className="text-[11px] font-semibold text-white/60 uppercase">Total</div>
                                    <div className="tabular font-display text-ball text-2xl font-extrabold">{clp(shown.slot.price)}</div>
                                </div>
                            </div>
                        </div>
                        <div className="space-y-4 p-6">
                            <dl className="grid grid-cols-2 gap-3 text-sm">
                                <Item icon={MapPin} label="Cancha" value={shown.court.name} />
                                <Item icon={Clock} label="Duración" value={minutes === 90 ? '1 h 30 min' : `${minutes / 60} h`} />
                            </dl>
                            <div className="bg-muted/60 space-y-2 rounded-2xl p-4 text-sm">
                                <p className="flex items-start gap-2">
                                    <Wallet className="text-club mt-0.5 size-4 shrink-0" /> <span>Se paga en el club, antes o después de jugar.</span>
                                </p>
                                <p className="flex items-start gap-2">
                                    <CalendarX2 className="text-club mt-0.5 size-4 shrink-0" />
                                    <span>
                                        Cancela sin cargo hasta {policies.free_cancel_hours} horas antes. Después de eso, la reserva se cobra.
                                    </span>
                                </p>
                                {isMember && (
                                    <p className="flex items-start gap-2">
                                        <Star className="mt-0.5 size-4 shrink-0 fill-amber-400 text-amber-400" />{' '}
                                        <span>Precio con tu beneficio de socio.</span>
                                    </p>
                                )}
                            </div>
                            {loggedIn ? (
                                <>
                                    <Textarea
                                        placeholder="¿Algo que debamos saber? (opcional)"
                                        rows={2}
                                        maxLength={255}
                                        value={form.data.notes}
                                        onChange={(e) => form.setData('notes', e.target.value)}
                                    />
                                    {Object.values(form.errors)[0] && <p className="text-destructive text-sm">{Object.values(form.errors)[0]}</p>}
                                    {unverifiedEmail !== null && (
                                        <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                                            <MailWarning className="mt-0.5 size-4 shrink-0" />
                                            <div>
                                                <p>
                                                    Para reservar en línea, primero confirma tu correo
                                                    {unverifiedEmail ? (
                                                        <>
                                                            {' '}
                                                            <strong>{unverifiedEmail}</strong>
                                                        </>
                                                    ) : null}{' '}
                                                    con el enlace que te enviamos.
                                                </p>
                                                {resend === 'sent' ? (
                                                    <p className="mt-1 font-semibold">Listo, revisa tu bandeja de entrada (y la carpeta de spam).</p>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={resend === 'sending'}
                                                        onClick={() =>
                                                            router.post(
                                                                route('verification.send'),
                                                                {},
                                                                {
                                                                    preserveScroll: true,
                                                                    preserveState: true,
                                                                    onStart: () => setResend('sending'),
                                                                    onSuccess: () => setResend('sent'),
                                                                    onError: () => setResend('idle'),
                                                                },
                                                            )
                                                        }
                                                        className="mt-1 inline-flex items-center gap-1 font-semibold underline underline-offset-2"
                                                    >
                                                        {resend === 'sending' && <Loader2 className="size-3.5 animate-spin" />}
                                                        Reenviar el correo
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                    <Button
                                        onClick={submit}
                                        disabled={form.processing || unverifiedEmail !== null}
                                        size="lg"
                                        className="bg-club hover:bg-club/90 h-13 w-full rounded-full text-base font-bold text-white"
                                    >
                                        {form.processing ? <Loader2 className="size-5 animate-spin" /> : null} Confirmar reserva
                                    </Button>
                                </>
                            ) : (
                                <div className="space-y-2 text-center">
                                    <Button
                                        asChild
                                        size="lg"
                                        className="bg-club hover:bg-club/90 h-13 w-full rounded-full text-base font-bold text-white"
                                    >
                                        <Link href={authLinks.login}>Ingresa para confirmar</Link>
                                    </Button>
                                    <p className="text-muted-foreground text-sm">
                                        ¿Primera vez?{' '}
                                        <Link href={authLinks.register} className="text-club font-semibold hover:underline">
                                            Crea tu cuenta gratis
                                        </Link>{' '}
                                        en un minuto.
                                    </p>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}

function Item({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
    return (
        <div className="rounded-xl border p-3">
            <dt className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold uppercase">
                <Icon className="size-3.5" /> {label}
            </dt>
            <dd className="mt-0.5 font-bold">{value}</dd>
        </div>
    );
}

function addMinutes(hhmm: string, add: number) {
    const t = toMinutes(hhmm) + add;
    return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
