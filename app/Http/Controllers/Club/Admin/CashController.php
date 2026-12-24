<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\ExpenseCategory;
use App\Enums\ExpenseKind;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Enums\Permission;
use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\CashHandover;
use App\Models\CashRegister;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use App\Services\BalanceService;
use App\Services\CashRegisterService;
use App\Services\ExpenseService;
use App\Services\HandoverService;
use App\Services\PaymentService;
use App\Services\SaleService;
use App\Support\BusinessDay;
use App\Support\CurrentClub;
use App\Support\Present;
use App\Support\SafeDate;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Caja del día: cobros, ventas de mesón, gastos, apertura/cierre y rendiciones. */
class CashController extends Controller
{
    public function __construct(protected CurrentClub $current) {}

    public function index(Request $request, CashRegisterService $registers, HandoverService $handovers, BalanceService $balances)
    {
        $club = $this->current->get();
        // La caja muestra la jornada: con cierre a las 4:00, a la 1:00 todavía es «ayer».
        $date = SafeDate::parse($request->query('fecha'), BusinessDay::today($club)->toDateString());
        $open = app(PaymentService::class)->openRegister($club->id);
        $user = $request->user();

        $payments = Payment::with(['payable', 'user', 'receiver', 'participant.user'])->whereBetween('paid_at', BusinessDay::range($club, $date, $date))->latest('paid_at')->get();
        $expenses = Expense::with('creator')->whereDate('spent_on', $date)->latest()->get();

        return Inertia::render('admin/cash/index', [
            'date' => $date->toDateString(),
            // Jornada en curso y hasta cuántos días atrás se puede fechar una venta olvidada.
            'today' => BusinessDay::today($club)->toDateString(),
            'backdate_days' => SaleService::MAX_BACKDATE_DAYS,
            'date_label' => ucfirst($date->translatedFormat('l j \d\e F')),
            'register' => $open ? [
                'id' => $open->id, 'opened_at' => $open->opened_at->format('d/m H:i'), 'opened_by' => $open->opener?->name,
                'opening_amount' => $open->opening_amount, 'expected' => $registers->expected($open),
            ] : null,
            'registers' => CashRegister::with(['opener', 'closer'])->whereNotNull('closed_at')->latest('closed_at')->limit(10)->get()->map(fn ($r) => [
                'id' => $r->id, 'opened_at' => $r->opened_at->format('d/m H:i'), 'closed_at' => $r->closed_at->format('d/m H:i'),
                'opened_by' => $r->opener?->name, 'closed_by' => $r->closer?->name, 'expected' => $r->expected, 'counted' => $r->counted,
                'difference' => $r->difference, 'notes' => $r->notes,
            ]),
            'payments' => $payments->map(fn ($p) => Present::payment($p) + [
                // Los pagos de ventas de mesón se pueden anular junto con la venta.
                'sale_id' => $p->payable instanceof Sale ? $p->payable_id : null,
                'sale_voided' => $p->payable instanceof Sale && $p->payable->isVoided(),
                'online' => $p->method === PaymentMethod::Flow,
            ]),
            // Cobros de hoy sin caja abierta: se sumarán a la caja cuando se abra.
            'orphans' => $open ? null : $registers->orphanPayments($club),
            'expenses' => $expenses->map(fn ($e) => ['id' => $e->id, 'category' => $e->category->getLabel(), 'description' => $e->description,
                'amount' => $e->amount, 'method' => $e->method->getLabel(), 'created_by' => $e->creator?->name]),
            'totals' => [
                'income' => (int) $payments->where('status', PaymentStatus::Paid)->sum('amount'),
                'expenses' => (int) $expenses->sum('amount'),
                'by_method' => collect(PaymentMethod::cases())->mapWithKeys(fn ($m) => [$m->value => ['label' => $m->getLabel(),
                    'amount' => (int) $payments->where('status', PaymentStatus::Paid)->where('method', $m)->sum('amount')]]),
            ],
            'my_pending' => $handovers->pendingFor($club, $user->id),
            'handovers_summary' => $user->hasPermission(Permission::CashConfirmHandovers, $club) || $user->hasPermission(Permission::FinanceView, $club) ? $handovers->summary($club) : [],
            'handovers' => CashHandover::with(['from', 'to', 'confirmer'])->latest('handed_at')->limit(20)->get()->map(fn ($h) => [
                'id' => $h->id, 'from' => $h->from?->name, 'to' => $h->to?->name, 'amount' => $h->amount, 'method' => $h->method->getLabel(),
                'handed_at' => $h->handed_at->format('d/m H:i'), 'confirmed' => $h->isConfirmed(), 'confirmed_by' => $h->confirmer?->name, 'notes' => $h->notes,
            ]),
            'owners' => $club->usersWithRole(Role::Owner)->get(['users.id', 'users.name']),
            'debtors' => collect($balances->debtors($club))->take(15)->map(fn ($r) => ['user' => Present::userBrief($r['user']), 'balance' => $r['balance'],
                'oldest' => $r['oldest']?->format('d/m/Y'), 'items' => $r['items']]),
            'expense_categories' => ExpenseCategory::optionsWithKind(),
            // Catálogo para la venta de mesón (vacío: el formulario ofrece atajos de texto).
            'products' => Product::with('stockSource')->where('active', true)->orderBy('category')->orderBy('name')->get()->map(fn (Product $p) => [
                'id' => $p->id, 'name' => $p->name, 'price' => $p->price, 'category' => $p->category->getLabel(),
                'track_stock' => $p->availableStock() !== null, 'stock' => (int) $p->availableStock(), 'low' => $p->isLow(),
            ]),
            'methods' => collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values(),
            'can_confirm' => $user->hasPermission(Permission::CashConfirmHandovers, $club),
            'can' => [
                'register' => $user->hasPermission(Permission::CashRegister, $club),
                'refund' => $user->hasPermission(Permission::PaymentsRefund, $club),
                'sale' => $user->hasPermission(Permission::SalesCreate, $club),
                'expense' => $user->hasPermission(Permission::ExpensesCreate, $club),
                'handover' => $user->hasPermission(Permission::CashHandover, $club),
                'discount' => $user->hasPermission(Permission::ReservationsDiscount, $club),
            ],
        ]);
    }

    public function open(Request $request, CashRegisterService $service)
    {
        $data = $request->validate(['opening_amount' => ['required', 'integer', 'min:0']]);
        $service->open($this->current->get(), $data['opening_amount'], $request->user());

        return back()->with('success', 'Caja abierta.');
    }

    public function close(Request $request, CashRegister $register, CashRegisterService $service)
    {
        $data = $request->validate(['counted' => ['required', 'array'], 'counted.*' => ['nullable', 'integer', 'min:0'], 'notes' => ['nullable', 'string', 'max:500']]);
        $closed = $service->close($register, array_filter($data['counted'], fn ($v) => $v !== null), $request->user(), $data['notes'] ?? null);
        $diff = $closed->difference;

        return back()->with('success', $diff === 0 ? 'Caja cerrada y cuadrada.' : 'Caja cerrada con diferencia de $'.number_format($diff, 0, ',', '.').'.');
    }

    public function sale(Request $request, SaleService $sales)
    {
        $buyer = $request->validate([
            'method' => ['required', Rule::in([...array_column(PaymentMethod::cases(), 'value'), SaleService::ON_ACCOUNT])],
            'user_id' => ['nullable', 'integer', Rule::exists('club_user', 'user_id')->where('club_id', $this->current->id())],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'date' => ['nullable', 'date_format:Y-m-d'],
        ]);
        // Carrito (`items`) o una sola línea con los campos sueltos.
        if ($request->has('items')) {
            $items = $request->validate([
                'items' => ['required', 'array', 'min:1', 'max:30'],
                'items.*.product_id' => ['nullable', 'integer'],
                'items.*.concept' => ['required_without:items.*.product_id', 'nullable', 'string', 'max:120'],
                'items.*.quantity' => ['required', 'integer', 'min:1', 'max:999'],
                'items.*.unit_price' => ['required_without:items.*.product_id', 'nullable', 'integer', 'min:0'],
            ])['items'];
        } else {
            $items = [$request->validate([
                'product_id' => ['nullable', 'integer'],
                'concept' => ['required_without:product_id', 'nullable', 'string', 'max:120'],
                'quantity' => ['required', 'integer', 'min:1', 'max:999'],
                'unit_price' => ['required_without:product_id', 'nullable', 'integer', 'min:0'],
            ])];
        }
        $items = array_map(fn (array $i) => array_intersect_key($i, array_flip(['product_id', 'concept', 'quantity', 'unit_price'])), $items);
        $sold = $sales->sellMany($this->current->get(), $items, $buyer, $request->user());
        $n = count($sold);
        $what = $n === 1 ? '' : " ({$n} productos)";

        return back()->with('success', $buyer['method'] === SaleService::ON_ACCOUNT
            ? "Venta{$what} anotada a la cuenta de {$sold[0]->customerName()}."
            : "Venta registrada{$what}".(! empty($buyer['date']) && $buyer['date'] !== BusinessDay::today($this->current->get())->toDateString()
                ? ' con fecha '.CarbonImmutable::parse($buyer['date'])->format('d/m').'.' : '.'));
    }

    /** Cobra un consumo que había quedado anotado a la cuenta. */
    public function paySale(Request $request, Sale $sale, PaymentService $payments)
    {
        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['required', Rule::enum(PaymentMethod::class)],
        ]);
        $payments->register($sale, $data['amount'], $data['method'], $request->user());

        return back()->with('success', 'Pago registrado.');
    }

    public function expense(Request $request, ExpenseService $expenses)
    {
        $data = $request->validate([
            'category' => ['required', Rule::enum(ExpenseCategory::class)],
            'kind' => ['nullable', Rule::enum(ExpenseKind::class)],
            'description' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['required', Rule::enum(PaymentMethod::class)],
            'spent_on' => ['nullable', 'date'],
        ]);
        $expenses->create($this->current->get(), $data, $request->user(), fromCash: true);

        return back()->with('success', 'Gasto registrado.');
    }

    /** Anula una venta de mesón: reembolsa lo pagado, deja de ser deuda y devuelve el stock. */
    public function voidSale(Request $request, Sale $sale, SaleService $sales)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $sales->void($sale, $data['reason'], $request->user());

        return back()->with('success', 'Venta anulada.');
    }

    public function handover(Request $request, HandoverService $service)
    {
        $data = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['required', Rule::in(['cash', 'transfer'])],
            'to_user_id' => ['nullable', 'integer', Rule::exists('club_user', 'user_id')->where('club_id', $this->current->id())],
            'notes' => ['nullable', 'string', 'max:255'],
        ], ['to_user_id.exists' => 'Esa persona no pertenece al club.']);
        $service->handover($this->current->get(), $request->user(), $data['amount'], $data['method'],
            ! empty($data['to_user_id']) ? User::find($data['to_user_id']) : null, $data['notes'] ?? null);

        return back()->with('success', 'Rendición registrada. Queda pendiente la confirmación del dueño.');
    }

    public function confirmHandover(Request $request, CashHandover $handover, HandoverService $service)
    {
        $service->confirm($handover, $request->user());

        return back()->with('success', 'Rendición confirmada.');
    }

    public function refund(Request $request, Payment $payment, PaymentService $service)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $service->refund($payment, $data['reason'], $request->user());
        $sale = $payment->payable instanceof Sale ? $payment->payable->fresh() : null;

        return back()->with('success', $sale?->isVoided() ? 'Pago reembolsado y venta anulada (el stock volvió al inventario).' : 'Pago reembolsado.');
    }

    /** Corrige el método de pago (p. ej. se marcó efectivo y era débito). */
    public function changeMethod(Request $request, Payment $payment, PaymentService $service)
    {
        $data = $request->validate(['method' => ['required', Rule::enum(PaymentMethod::class)->except([PaymentMethod::Flow])]]);
        $service->changeMethod($payment, $data['method'], $request->user());

        return back()->with('success', 'Método de pago corregido: ahora es '.mb_strtolower(PaymentMethod::from($data['method'])->getLabel()).'.');
    }
}
