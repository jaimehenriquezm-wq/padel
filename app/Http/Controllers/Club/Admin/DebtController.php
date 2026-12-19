<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Services\DebtService;
use App\Support\CurrentClub;
use Inertia\Inertia;

/** Deudores: todo lo pendiente de cobro, persona por persona, con acceso directo a donde se cobra. */
class DebtController extends Controller
{
    public function index(CurrentClub $current, DebtService $debts)
    {
        $people = $debts->people($current->get());

        return Inertia::render('admin/debts/index', [
            'people' => $people,
            'total' => array_sum(array_column($people, 'total')),
        ]);
    }
}
