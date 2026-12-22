import { EmptyState } from '@/components/padel/empty-state';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AdminLayout from '@/layouts/admin-layout';
import { clp, initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CalendarDays, CheckCircle2, MessageCircle, Search, ShoppingBag, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';

type Area = 'club' | 'tournament' | 'all';
const AREAS: { value: Area; label: string }[] = [
    { value: 'club', label: 'Reservas y consumos' },
    { value: 'tournament', label: 'Torneos' },
    { value: 'all', label: 'Todo' },
];

interface DebtItem {
    kind: 'reservation' | 'registration' | 'sale';
    /** `tournament`: inscripciones y consumos anotados a una inscripción. */
    area: 'club' | 'tournament';
    concept: string;
    date: string;
    amount: number;
    link: { route: string; params: Record<string, string | number | null> };
}

interface Person {
    key: string;
    name: string;
    user_id: number | null;
    phone: string | null;
    total: number;
    oldest: string;
    items: DebtItem[];
}

const icons = { reservation: CalendarDays, registration: Trophy, sale: ShoppingBag };

function waLink(phone: string, text: string) {
    const digits = phone.replace(/\D/g, '');
    const full = digits.length === 9 ? `56${digits}` : digits;
    return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export default function DebtsIndex({ people: everyone }: { people: Person[]; total: number }) {
    const [q, setQ] = useState('');
    // Los torneos van aparte: así lo del día (reservas y consumos) no se mezcla con las inscripciones.
    const [area, setArea] = useState<Area>('club');
    const byArea = useMemo(() => {
        const of = (a: Area) =>
            everyone
                .map((p) => {
                    const items = a === 'all' ? p.items : p.items.filter((i) => i.area === a);
                    return { ...p, items, total: items.reduce((s, i) => s + i.amount, 0), oldest: items[0]?.date ?? p.oldest };
                })
                .filter((p) => p.items.length > 0)
                .sort((x, y) => y.total - x.total);
        return { club: of('club'), tournament: of('tournament'), all: of('all') };
    }, [everyone]);
    const people = byArea[area];
    const total = people.reduce((s, p) => s + p.total, 0);
    const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));

    return (
        <AdminLayout title="Deudores">
            <PageHeader
                eyebrow="Operación"
                title="Deudores"
                description="Todo lo que se le debe al club, persona por persona: reservas, inscripciones a torneos y consumos. Toca «Cobrar» para ir a donde se registra el pago; al pagar, sale de esta lista."
            />

            <div className="bg-muted/60 mb-4 inline-flex rounded-xl p-1" role="tablist">
                {AREAS.map((a) => {
                    const n = byArea[a.value].reduce((s, p) => s + p.total, 0);
                    return (
                        <button
                            key={a.value}
                            type="button"
                            role="tab"
                            aria-selected={area === a.value}
                            onClick={() => setArea(a.value)}
                            className={cn(
                                'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                                area === a.value ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {a.label}
                            <span className="tabular text-muted-foreground ml-1.5 text-xs">{clp(n)}</span>
                        </button>
                    );
                })}
            </div>

            {people.length === 0 ? (
                <EmptyState
                    icon={CheckCircle2}
                    title="Nadie debe"
                    description={area === 'tournament' ? 'No hay inscripciones por cobrar.' : 'No hay cobros pendientes.'}
                />
            ) : (
                <>
                    <div className="mb-4 flex flex-wrap items-center gap-3">
                        <div className="bg-card rounded-2xl border px-4 py-3 shadow-xs">
                            <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Por cobrar</div>
                            <div className="tabular text-2xl font-extrabold text-amber-600">{clp(total)}</div>
                            <div className="text-muted-foreground text-xs">
                                {people.length} {people.length === 1 ? 'persona' : 'personas'}
                            </div>
                        </div>
                        <div className="relative min-w-56 flex-1 sm:max-w-xs">
                            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre" className="pl-9" />
                        </div>
                    </div>

                    <div className="grid gap-3">
                        {shown.map((p) => (
                            <div key={p.key} className="bg-card overflow-hidden rounded-2xl border shadow-xs">
                                <div className="flex items-center gap-3 border-b px-4 py-3 sm:px-5">
                                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-xs font-bold text-amber-700 dark:text-amber-300">
                                        {initials(p.name)}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        {p.user_id ? (
                                            <Link href={route('admin.members.show', p.user_id)} className="truncate font-semibold hover:underline">
                                                {p.name}
                                            </Link>
                                        ) : (
                                            <div className="truncate font-semibold">
                                                {p.name} <span className="text-muted-foreground text-xs font-normal">(invitado)</span>
                                            </div>
                                        )}
                                        <div className="text-muted-foreground truncate text-xs">
                                            {p.items.length} {p.items.length === 1 ? 'cobro' : 'cobros'} · desde el {p.oldest}
                                            {p.phone && ` · ${p.phone}`}
                                        </div>
                                    </div>
                                    {p.phone && (
                                        <Button
                                            asChild
                                            size="icon"
                                            variant="ghost"
                                            className="size-8 text-emerald-600"
                                            title="Recordarle por WhatsApp"
                                        >
                                            <a
                                                href={waLink(
                                                    p.phone,
                                                    `Hola ${p.name.split(' ')[0]}, te recordamos que tienes ${clp(p.total)} pendiente en el club. ¡Gracias!`,
                                                )}
                                                target="_blank"
                                                rel="noreferrer"
                                                aria-label="Recordarle por WhatsApp"
                                            >
                                                <MessageCircle />
                                            </a>
                                        </Button>
                                    )}
                                    <span className="tabular shrink-0 text-lg font-bold text-amber-600">{clp(p.total)}</span>
                                </div>
                                <ul className="divide-y">
                                    {p.items.map((i, idx) => {
                                        const Icon = icons[i.kind];
                                        return (
                                            <li key={idx} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                                                <Icon className="text-muted-foreground size-4 shrink-0" />
                                                <div className="min-w-0 flex-1">
                                                    <div className="truncate">{i.concept}</div>
                                                    <div className="text-muted-foreground text-xs">{i.date}</div>
                                                </div>
                                                <span className="tabular shrink-0 font-semibold">{clp(i.amount)}</span>
                                                <Button asChild size="sm" variant="outline" className="h-8 shrink-0">
                                                    <Link href={route(i.link.route, i.link.params as never)}>Cobrar</Link>
                                                </Button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ))}
                        {shown.length === 0 && <p className="text-muted-foreground text-sm">Nadie con ese nombre.</p>}
                    </div>
                </>
            )}
        </AdminLayout>
    );
}
