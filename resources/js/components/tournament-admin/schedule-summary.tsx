import { shortDay } from '@/components/padel/unavailability-editor';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CalendarClock, CircleAlert, CircleCheck, Download, Flag } from 'lucide-react';
import { ScheduleDays } from './schedule-dialog';
import type { ScheduleSummary } from './types';

/**
 * Planilla de la programación, a la vista en el torneo: hasta cuándo va la fase de grupos (y si cumple el tope),
 * cuántos partidos quedan sin horario y cómo queda cada día. Se descarga para Excel.
 */
export function ScheduleSummaryCard({
    summary,
    groupsUntil,
    sheetUrl,
    onSchedule,
}: {
    summary: ScheduleSummary;
    groupsUntil: string | null | undefined;
    sheetUrl: string;
    onSchedule: () => void;
}) {
    if (summary.total === 0) return null;
    const pending = summary.unscheduled_groups + summary.unscheduled_knockout;
    const late = !!groupsUntil && !!summary.groups_end_at && summary.groups_end_at > groupsUntil;
    const groupsOk = summary.unscheduled_groups === 0 && !late && !!summary.groups_end;
    const until = groupsUntil ? `${shortDay(groupsUntil.split(' ')[0])} ${groupsUntil.split(' ')[1]}` : null;

    return (
        <section className="bg-card mt-4 rounded-2xl border p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-center gap-2 font-bold">
                        <CalendarClock className="text-primary size-5" /> Programación
                    </h2>
                    <p className="text-muted-foreground text-sm">
                        <strong className="tabular text-foreground">{summary.scheduled}</strong> de {summary.total} partidos con horario
                        {pending > 0 && (
                            <>
                                {' · '}
                                <span className="font-semibold text-rose-600">{pending} sin horario</span>
                            </>
                        )}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" asChild>
                        <a href={sheetUrl}>
                            <Download /> Planilla (Excel)
                        </a>
                    </Button>
                    <Button size="sm" variant="outline" onClick={onSchedule}>
                        <CalendarClock /> Programar
                    </Button>
                </div>
            </div>

            <div
                className={cn(
                    'mt-3 flex items-start gap-2 rounded-xl border-2 px-3 py-2 text-sm',
                    !summary.groups_end && summary.unscheduled_groups === 0
                        ? 'border-dashed'
                        : groupsOk
                          ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/10'
                          : 'border-rose-300 bg-rose-50/60 dark:border-rose-500/40 dark:bg-rose-500/10',
                )}
            >
                {groupsOk ? (
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                ) : summary.groups_end || summary.unscheduled_groups ? (
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose-600" />
                ) : (
                    <Flag className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                )}
                <div>
                    <div className="font-semibold">
                        Fase de grupos: {until ? <>tope {until}</> : 'sin tope definido'}
                        {summary.groups_end && <> · termina {summary.groups_end}</>}
                    </div>
                    <div className="text-muted-foreground text-xs">
                        {summary.unscheduled_groups > 0
                            ? `${summary.unscheduled_groups} partidos de grupos no alcanzan a programarse${until ? ' antes del tope' : ''}. Agrega jornadas o canchas, mueve el tope o revisa las restricciones en el Cuadro de cada categoría.`
                            : late
                              ? 'Termina después del tope: vuelve a programar con el tope puesto.'
                              : summary.groups_end
                                ? 'Todos los partidos de grupos tienen horario.'
                                : 'Define el tope en «Programar» (p. ej. sábado 16:00) para dejar libre el resto para la llave.'}
                    </div>
                </div>
            </div>

            <ScheduleDays days={summary.days} className="mt-3" />
        </section>
    );
}
