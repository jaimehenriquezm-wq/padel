import { NativeSelect } from '@/components/padel/field';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import { ArrowLeftRight, CircleAlert, Clock, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { type CategoryData, type GroupRestrictions, keep } from './types';

/**
 * Restricciones de la fase de grupos, a la vista después del sorteo: qué parejas tienen restricciones, qué partidos
 * no tienen ningún horario posible (o muy pocos) dentro de las jornadas, y una forma de cambiar parejas de grupo.
 */
export function GroupRestrictionsPanel({ category, report }: { category: CategoryData; report: GroupRestrictions[] }) {
    const [a, setA] = useState('');
    const [b, setB] = useState('');
    const [busy, setBusy] = useState(false);
    const clashes = report.flatMap((g) => g.matches.filter((m) => m.options === 0));
    const tight = report.flatMap((g) => g.matches.filter((m) => m.options > 0));
    const withRules = report.reduce((s, g) => s + g.pairs.length, 0);
    const pairs = category.groups.flatMap((g) =>
        g.standings.filter((r) => r.registration_id).map((r) => ({ id: r.registration_id as number, label: `${g.name} · ${r.name}`, group: g.id })),
    );
    const groupOf = (id: string) => pairs.find((p) => String(p.id) === id)?.group;
    const swap = () => {
        setBusy(true);
        router.post(
            route('admin.categories.swap', { category: category.id }),
            { a: Number(a), b: Number(b) },
            {
                ...keep,
                onSuccess: () => {
                    setA('');
                    setB('');
                },
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <section
            className={cn(
                'rounded-2xl border-2 p-4 sm:p-5',
                clashes.length ? 'border-rose-300 bg-rose-50/50 dark:border-rose-500/40 dark:bg-rose-500/5' : 'bg-card',
            )}
        >
            <h3 className="flex items-center gap-2 font-bold">
                <Clock className="text-primary size-5" /> Restricciones horarias
            </h3>
            <p className="text-muted-foreground text-sm">
                {withRules} {withRules === 1 ? 'pareja tiene' : 'parejas tienen'} restricciones.{' '}
                {clashes.length > 0 ? (
                    <strong className="text-rose-600">
                        {clashes.length} {clashes.length === 1 ? 'partido no tiene' : 'partidos no tienen'} ningún horario posible
                    </strong>
                ) : (
                    'Ningún partido queda sin horario posible'
                )}
                {tight.length > 0 && `, y ${tight.length} ${tight.length === 1 ? 'tiene' : 'tienen'} solo 1 o 2`}. Se calcula con las jornadas y el
                tope de grupos de la última programación.
            </p>

            {report.length > 0 && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {report.map((g) => (
                        <div key={g.group} className="bg-background rounded-xl border p-3 text-sm">
                            <div className="mb-1 font-semibold">{g.group}</div>
                            {g.matches.map((m) => (
                                <div
                                    key={m.id}
                                    className={cn(
                                        'mb-1 flex items-start gap-1.5 rounded-md px-2 py-1 text-xs font-medium',
                                        m.options === 0
                                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200'
                                            : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
                                    )}
                                >
                                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                                    <span>
                                        {m.label}:{' '}
                                        {m.options === 0 ? 'sin horario posible' : `solo ${m.options} horario${m.options === 1 ? '' : 's'}`}
                                    </span>
                                </div>
                            ))}
                            <ul className="grid gap-1">
                                {g.pairs.map((p) => (
                                    <li key={p.id} className="text-xs">
                                        <span className="font-medium">{p.name}</span>
                                        <span className="text-muted-foreground"> — {p.text.replace(/^No puede: /, 'no puede ')}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            )}

            {pairs.length > 3 && !category.has_knockout && (
                <div className="mt-4 border-t pt-3">
                    <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                        <ArrowLeftRight className="size-4" /> Cambiar parejas de grupo
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <NativeSelect value={a} onChange={(e) => setA(e.target.value)} aria-label="Pareja que sale">
                            <option value="">Pareja…</option>
                            {pairs.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.label}
                                </option>
                            ))}
                        </NativeSelect>
                        <NativeSelect value={b} onChange={(e) => setB(e.target.value)} aria-label="Pareja de otro grupo">
                            <option value="">…se cambia con</option>
                            {pairs
                                .filter((p) => !a || p.group !== groupOf(a))
                                .map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.label}
                                    </option>
                                ))}
                        </NativeSelect>
                        <Button onClick={swap} disabled={!a || !b || busy}>
                            {busy ? <Loader2 className="animate-spin" /> : <ArrowLeftRight />} Cambiar
                        </Button>
                    </div>
                    <p className="text-muted-foreground mt-1 text-xs">
                        Cada pareja toma el lugar de la otra en su grupo, con sus partidos. Solo antes de que jueguen.
                    </p>
                </div>
            )}
        </section>
    );
}
