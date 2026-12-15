import { Avatar } from '@/components/club-admin/common';
import { EmptyState } from '@/components/padel/empty-state';
import { PageHeader } from '@/components/padel/page-header';
import { daysBetween, longDate, PeriodPicker } from '@/components/padel/period-picker';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import AdminLayout from '@/layouts/admin-layout';
import { dateLabel, num } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowLeft, CalendarCheck, Clock, Download, Users, UserX } from 'lucide-react';
import { Fragment, useState } from 'react';

type Row = { user: { id: number; name: string }; days: number; dates: string[]; shifts: number; hours: number; absences: number };

export default function ShiftReport({ from, to, rows }: { from: string; to: string; rows: Row[] }) {
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState<number | null>(null);
    const days = daysBetween(from, to);
    const totalDays = rows.reduce((a, r) => a + r.days, 0);
    const totalHours = rows.reduce((a, r) => a + r.hours, 0);
    const totalAbsences = rows.reduce((a, r) => a + r.absences, 0);

    return (
        <AdminLayout title="Días trabajados">
            <PageHeader
                eyebrow={
                    <Link href={route('admin.shifts.index')} className="inline-flex items-center gap-1 hover:underline">
                        <ArrowLeft className="size-3" /> Turnos del personal
                    </Link>
                }
                title="Días trabajados"
                description={
                    <>
                        Del {longDate(from)} al {longDate(to)} · {days} {days === 1 ? 'día' : 'días'}
                    </>
                }
                actions={
                    <Button asChild variant="outline">
                        <a href={route('admin.shifts.export', { desde: from, hasta: to })}>
                            <Download /> Exportar CSV
                        </a>
                    </Button>
                }
            />
            <div className="mt-6">
                <PeriodPicker from={from} to={to} routeName="admin.shifts.report" onLoading={setLoading} />
            </div>

            <div className={cn('transition-opacity', loading && 'opacity-60')}>
                <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <StatCard label="Personas" value={num(rows.length)} icon={Users} />
                    <StatCard label="Días-persona" value={num(totalDays)} icon={CalendarCheck} tone="success" hint="Suma de días trabajados" />
                    <StatCard label="Horas" value={num(Math.round(totalHours))} icon={Clock} />
                    <StatCard label="Inasistencias" value={num(totalAbsences)} icon={UserX} tone={totalAbsences ? 'danger' : 'muted'} />
                </div>

                <div className="bg-card mt-6 rounded-2xl border">
                    {rows.length === 0 ? (
                        <EmptyState
                            icon={CalendarCheck}
                            title="Sin turnos en el período"
                            description="Asigna turnos en la agenda para ver aquí los días trabajados."
                            className="m-5"
                        />
                    ) : (
                        <table className="w-full text-sm">
                            <thead className="text-muted-foreground text-left text-xs uppercase">
                                <tr className="border-b">
                                    <th className="py-2.5 pl-5 font-semibold">Persona</th>
                                    <th className="py-2.5 text-right font-semibold">Días</th>
                                    <th className="hidden py-2.5 text-right font-semibold sm:table-cell">Turnos</th>
                                    <th className="py-2.5 text-right font-semibold">Horas</th>
                                    <th className="py-2.5 pr-5 text-right font-semibold">Faltas</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rows.map((r) => (
                                    <Fragment key={r.user.id}>
                                        <tr
                                            className="hover:bg-muted/40 cursor-pointer"
                                            onClick={() => setOpen(open === r.user.id ? null : r.user.id)}
                                        >
                                            <td className="py-3 pl-5">
                                                <div className="flex items-center gap-2.5">
                                                    <Avatar id={r.user.id} name={r.user.name} className="size-7 text-[10px]" />
                                                    <span className="font-medium">{r.user.name}</span>
                                                </div>
                                            </td>
                                            <td className="tabular font-display py-3 text-right text-lg font-bold">{r.days}</td>
                                            <td className="tabular text-muted-foreground hidden py-3 text-right sm:table-cell">{r.shifts}</td>
                                            <td className="tabular py-3 text-right">{r.hours.toLocaleString('es-CL')}</td>
                                            <td
                                                className={cn(
                                                    'tabular py-3 pr-5 text-right',
                                                    r.absences ? 'font-semibold text-rose-600' : 'text-muted-foreground',
                                                )}
                                            >
                                                {r.absences}
                                            </td>
                                        </tr>
                                        {open === r.user.id && (
                                            <tr className="bg-muted/30">
                                                <td colSpan={5} className="px-5 py-3">
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {r.dates.map((d) => (
                                                            <span key={d} className="bg-background rounded-full border px-2 py-0.5 text-xs">
                                                                {dateLabel(d)}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </AdminLayout>
    );
}
