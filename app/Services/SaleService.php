<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Club;
use App\Models\Sale;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Ventas de mesón: se cobran al momento o se anotan a la cuenta del jugador. */
class SaleService
{
    /** Medio especial: no se cobra ahora, queda como deuda del jugador. */
    public const ON_ACCOUNT = 'account';

    public function __construct(protected PaymentService $payments) {}

    /**
     * @param  array{concept:string, quantity:int, unit_price:int, method:string, user_id?:?int, customer_name?:?string}  $data
     */
    public function sell(Club $club, array $data, User $seller): Sale
    {
        $userId = $data['user_id'] ?? null;
        $onAccount = $data['method'] === self::ON_ACCOUNT;
        if ($onAccount && ! $userId) {
            throw new BusinessRuleException('Para anotar a la cuenta hay que elegir al jugador.');
        }
        if ($userId && ! User::find($userId)?->membershipIn($club)) {
            throw new BusinessRuleException('El jugador no pertenece al club.');
        }

        return DB::transaction(function () use ($club, $data, $seller, $userId, $onAccount) {
            $sale = Sale::create([
                'club_id' => $club->id,
                'concept' => $data['concept'], 'quantity' => $data['quantity'], 'unit_price' => $data['unit_price'],
                'total' => $data['quantity'] * $data['unit_price'],
                'user_id' => $userId,
                'customer_name' => $userId ? null : (trim((string) ($data['customer_name'] ?? '')) ?: null),
                'sold_by' => $seller->id, 'sold_at' => now(),
            ]);
            if (! $onAccount && $sale->total > 0) {
                $this->payments->register($sale, $sale->total, $data['method'], $seller);
            }

            return $sale;
        });
    }
}
