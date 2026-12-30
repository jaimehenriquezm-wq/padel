import { SectionTitle } from '@/components/padel/page-header';
import { clp, dateLabel } from '@/lib/format';

export type Monthly = {
    /** Meses «AAAA-MM», del más antiguo al más reciente. */
    months: string[];
    rows: { value: string; category: string; amounts: number[]; total: number }[];
    totals: number[];
    total: number;
};

/** Gastos por categoría y mes. Al tocar un monto se abre el detalle de ese mes (y de esa categoría). */
export function MonthlyExpenses({
    data,
    onOpen,
}: {
    data: Monthly;
    onOpen: (month: string, category: { value: string; label: string } | null) => void;
}) {
    const amount = (month: string, value: number, category: { value: string; label: string } | null) =>
        value > 0 ? (
            <button
                type="button"
                onClick={() => onOpen(month, category)}
                title="Ver el detalle"
                className="hover:bg-accent hover:text-primary rounded-md px-2 py-1 transition hover:underline"
            >
                {clp(value)}
            </button>
        ) : (
            <span className="text-muted-foreground px-2">—</span>
        );

    return (
        <div className="bg-card mt-6 rounded-2xl border p-5">
            <SectionTitle>Gastos mes a mes</SectionTitle>
            {data.rows.length === 0 ? (
                <p className="text-muted-foreground text-sm">No hay gastos registrados en estos meses.</p>
            ) : (
                <>
                    <p className="text-muted-foreground mb-3 text-xs">Toca un monto para ver el detalle de ese mes.</p>
                    <div className="-mx-5 overflow-x-auto px-5">
                        <table className="tabular w-full text-sm">
                            <thead className="text-muted-foreground text-xs">
                                <tr className="border-b">
                                    <th className="py-2 pr-3 text-left font-semibold">Categoría</th>
                                    {data.months.map((m) => (
                                        <th key={m} className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                                            {dateLabel(`${m}-01`, { month: 'short', year: '2-digit' })}
                                        </th>
                                    ))}
                                    <th className="py-2 pl-3 text-right font-semibold">Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {data.rows.map((r) => (
                                    <tr key={r.value}>
                                        <td className="py-1.5 pr-3 font-medium whitespace-nowrap">{r.category}</td>
                                        {r.amounts.map((a, i) => (
                                            <td key={data.months[i]} className="py-1.5 text-right whitespace-nowrap">
                                                {amount(data.months[i], a, { value: r.value, label: r.category })}
                                            </td>
                                        ))}
                                        <td className="py-1.5 pl-3 text-right font-semibold whitespace-nowrap">{clp(r.total)}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr className="border-t-2 font-bold">
                                    <td className="py-2 pr-3">Total</td>
                                    {data.totals.map((t, i) => (
                                        <td key={data.months[i]} className="py-2 text-right whitespace-nowrap">
                                            {amount(data.months[i], t, null)}
                                        </td>
                                    ))}
                                    <td className="py-2 pl-3 text-right whitespace-nowrap">{clp(data.total)}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
