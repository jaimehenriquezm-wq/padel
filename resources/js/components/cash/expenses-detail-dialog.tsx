import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { clp } from '@/lib/format';
import { Link } from '@inertiajs/react';
import { PiggyBank } from 'lucide-react';

type DayExpense = { id: number; category: string; description: string; amount: number; method: string; created_by: string | null };

/** Detalle de los gastos del día, con acceso a los del mes en Finanzas (si el perfil puede verla). */
export function ExpensesDetailDialog({
    open,
    onOpenChange,
    expenses,
    date,
    dateLabel,
    canSeeMonth,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    expenses: DayExpense[];
    date: string;
    dateLabel: string;
    canSeeMonth: boolean;
}) {
    const [y, m] = date.split('-').map(Number);
    const month = date.slice(0, 7);
    const monthEnd = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Gastos del día</DialogTitle>
                    <DialogDescription>{dateLabel}</DialogDescription>
                </DialogHeader>
                {expenses.length === 0 ? (
                    <p className="text-muted-foreground py-6 text-center text-sm">No hay gastos registrados este día.</p>
                ) : (
                    <div className="overflow-hidden rounded-xl border">
                        <ul className="divide-y">
                            {expenses.map((e) => (
                                <li key={e.id} className="flex items-center gap-3 px-3 py-2.5">
                                    <div className="min-w-0 flex-1">
                                        <div className="text-sm font-medium">{e.description}</div>
                                        <div className="text-muted-foreground text-xs">
                                            {[e.category, e.method, e.created_by && `registró ${e.created_by}`].filter(Boolean).join(' · ')}
                                        </div>
                                    </div>
                                    <span className="tabular shrink-0 font-bold">{clp(e.amount)}</span>
                                </li>
                            ))}
                        </ul>
                        <div className="bg-muted/50 flex justify-between px-3 py-2 text-sm font-semibold">
                            <span>
                                {expenses.length} {expenses.length === 1 ? 'gasto' : 'gastos'}
                            </span>
                            <span className="tabular">{clp(expenses.reduce((s, e) => s + e.amount, 0))}</span>
                        </div>
                    </div>
                )}
                {canSeeMonth && (
                    <DialogFooter>
                        <Button variant="outline" asChild>
                            <Link href={`${route('admin.finance.index', { desde: `${month}-01`, hasta: monthEnd })}#gastos`}>
                                <PiggyBank /> Ver los gastos del mes
                            </Link>
                        </Button>
                    </DialogFooter>
                )}
            </DialogContent>
        </Dialog>
    );
}
