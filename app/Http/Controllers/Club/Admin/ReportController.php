<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\Reservation;
use App\Services\ReportService;
use App\Support\Csv;
use App\Support\CurrentClub;
use App\Support\SafeDate;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function __construct(protected CurrentClub $current, protected ReportService $reports) {}

    public function index(Request $request)
    {
        [$from, $to] = $this->range($request);
        $club = $this->current->get();

        return Inertia::render('admin/reports/index', [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'courts' => $this->reports->courtPerformance($club, $from, $to),
            'daily' => $this->reports->dailyByCourt($club, $from, $to),
            'heatmap' => $this->reports->heatmap($club, $from, $to),
            'income' => $this->reports->income($club, $from, $to),
            'coaches' => $this->reports->coaches($club, $from, $to),
            'players' => $this->reports->players($club, $from, $to),
        ]);
    }

    /** Exporta las reservas del período a CSV (se abre en Excel). */
    public function export(Request $request): StreamedResponse
    {
        [$from, $to] = $this->range($request);
        $rows = Reservation::with(['court', 'user', 'coach', 'creator'])
            ->whereBetween('starts_at', [$from->startOfDay(), $to->endOfDay()])->orderBy('starts_at')->get();

        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Fecha', 'Inicio', 'Término', 'Cancha', 'Titular', 'Teléfono', 'Tipo', 'Estado', 'Precio lista', 'Descuento', 'Motivo descuento', 'Total', 'Pagado', 'Saldo', 'Profesor', 'Monto profesor', 'Creada por'], ';');
            foreach ($rows as $r) {
                fputcsv($out, Csv::safe([$r->starts_at->format('d/m/Y'), $r->starts_at->format('H:i'), $r->ends_at->format('H:i'), $r->court?->name,
                    $r->holderName(), $r->holderPhone(), $r->type->getLabel(), $r->status->getLabel(), $r->list_price, $r->discount,
                    $r->discount_reason, $r->amountDue(), $r->paid, $r->balance(), $r->coach?->name, $r->coach_amount, $r->creator?->name]), ';');
            }
            fclose($out);
        }, 'reservas-'.$from->format('Ymd').'-'.$to->format('Ymd').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    protected function range(Request $request): array
    {
        $from = SafeDate::parse($request->query('desde'), today()->subDays(29)->toDateString());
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
