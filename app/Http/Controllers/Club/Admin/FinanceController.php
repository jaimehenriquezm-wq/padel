<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\ExpenseCategory;
use App\Enums\ExpenseKind;
use App\Enums\PaymentMethod;
use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Sale;
use App\Services\ExpenseService;
use App\Services\FinanceService;
use App\Support\BusinessDay;
use App\Support\Csv;
use App\Support\CurrentClub;
use App\Support\Present;
use App\Support\SafeDate;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Finanzas del club: ingresos, gastos fijos y variables, ventas de mesón y ganancia por período. */
class FinanceController extends Controller
{
    public const MAX_MOVEMENTS = 5000;

    public function __construct(protected CurrentClub $current) {}

    public function index(Request $request, FinanceService $finance)
    {
        [$from, $to] = $this->range($request);
        $club = $this->current->get();

        return Inertia::render('admin/finance/index', [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'summary' => $finance->summary($club, $from, $to),
            'monthly' => $finance->expensesByMonth($club, $to),
            'expenses' => Expense::with('creator')->whereBetween('spent_on', [$from->startOfDay(), $to->endOfDay()])
                ->orderByDesc('spent_on')->orderByDesc('id')->limit(500)->get()->map(fn ($e) => Present::expense($e)),
            'sales' => Sale::with(['user', 'seller'])->whereBetween('sold_at', BusinessDay::range($club, $from, $to))
                ->latest('sold_at')->limit(500)->get()->map(fn ($s) => Present::sale($s) + ['voided' => $s->isVoided(), 'void_reason' => $s->void_reason]),
            'categories' => ExpenseCategory::optionsWithKind(),
            'kinds' => ExpenseKind::optionList(),
            'methods' => collect(PaymentMethod::optionList())->reject(fn ($m) => $m['value'] === 'flow')->values(),
        ]);
    }

    /** Resumen financiero: qué entró, qué salió, cuánto queda y la rentabilidad entre dos fechas. */
    public function statement(Request $request, FinanceService $finance)
    {
        [$from, $to] = $this->range($request);
        $data = $finance->statement($this->current->get(), $from, $to);
        $count = count($data['movements']);
        // En pantalla, los más recientes; la planilla los trae todos.
        $data['movements'] = array_slice(array_reverse($data['movements']), 0, self::MAX_MOVEMENTS);

        return Inertia::render('admin/finance/statement', [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'statement' => $data,
            'movements_count' => $count,
        ]);
    }

    /** Todos los movimientos del período en CSV (se abre en Excel), con el saldo acumulado y los totales. */
    public function exportStatement(Request $request, FinanceService $finance): StreamedResponse
    {
        [$from, $to] = $this->range($request);
        $data = $finance->statement($this->current->get(), $from, $to);

        return response()->streamDownload(function () use ($data) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Fecha', 'Hora', 'Movimiento', 'Concepto', 'Detalle', 'Quién pagó', 'Medio', 'Registró', 'Entró', 'Salió', 'Queda'], ';');
            $balance = 0;
            foreach ($data['movements'] as $m) {
                $in = $m['type'] === 'in';
                $balance += $in ? $m['amount'] : -$m['amount'];
                fputcsv($out, Csv::safe([CarbonImmutable::parse($m['date'])->format('d/m/Y'), $m['time'], $in ? 'Entrada' : 'Salida', $m['group'],
                    $m['detail'], $m['person'], $m['method'], $m['by'], $in ? $m['amount'] : null, $in ? null : $m['amount'], $balance]), ';');
            }
            fputcsv($out, ['Total', '', '', '', '', '', '', '', $data['in'], $data['out'], $data['net']], ';');
            fputcsv($out, ['Rentabilidad', $data['margin'] === null ? 'Sin ingresos' : str_replace('.', ',', (string) $data['margin']).'%'], ';');
            fclose($out);
        }, 'resumen-financiero-'.$from->format('Ymd').'-'.$to->format('Ymd').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function store(Request $request, ExpenseService $expenses)
    {
        $expenses->create($this->current->get(), $this->validated($request), $request->user());

        return back()->with('success', 'Gasto registrado.');
    }

    public function update(Request $request, Expense $expense, ExpenseService $expenses)
    {
        $expenses->update($expense, $this->validated($request));

        return back()->with('success', 'Gasto actualizado.');
    }

    public function destroy(Expense $expense, ExpenseService $expenses)
    {
        $expenses->delete($expense);

        return back()->with('success', 'Gasto eliminado.');
    }

    public function copyFixed(Request $request, ExpenseService $expenses)
    {
        $data = $request->validate(['month' => ['required', 'date_format:Y-m']]);
        $n = $expenses->copyFixedFromPreviousMonth($this->current->get(), CarbonImmutable::parse($data['month'].'-01'), $request->user());

        return back()->with($n ? 'success' : 'error', $n
            ? "Se copiaron {$n} ".($n === 1 ? 'gasto fijo' : 'gastos fijos').' del mes anterior. Revisa los montos.'
            : 'No hay gastos fijos del mes anterior que falten en este mes.');
    }

    protected function validated(Request $request): array
    {
        return $request->validate([
            'category' => ['required', Rule::enum(ExpenseCategory::class)],
            'kind' => ['required', Rule::enum(ExpenseKind::class)],
            'description' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['required', Rule::enum(PaymentMethod::class)],
            'spent_on' => ['required', 'date'],
        ]);
    }

    protected function range(Request $request): array
    {
        $from = SafeDate::parse($request->query('desde'), today()->startOfMonth()->toDateString());
        $to = SafeDate::parse($request->query('hasta'));
        if ($from->gt($to)) {
            [$from, $to] = [$to, $from];
        }
        if ($from->diffInDays($to) > 400) {
            $from = $to->subDays(400);
        }

        return [$from, $to];
    }
}
