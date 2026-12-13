<?php

namespace App\Services;

use App\Models\Court;
use App\Models\Rate;
use App\Models\User;
use Carbon\CarbonInterface;

/**
 * Calcula el precio de lista de un turno.
 * Busca la tarifa activa y vigente de esa cancha (o general), día, franja y duración.
 * Si no hay tarifa exacta para la duración, prorratea la tarifa de la franja por minuto.
 */
class PricingService
{
    public function quote(Court $court, CarbonInterface $start, int $minutes, ?User $user = null): array
    {
        $rate = $this->findRate($court, $start, $minutes);
        if (! $rate) {
            return ['price' => 0, 'rate' => null, 'member' => false, 'lighting' => 0];
        }

        $isMember = $user && $user->membershipIn($court->club_id)?->isActiveMember();
        $base = ($isMember && $rate->member_price !== null) ? $rate->member_price : $rate->price;
        $price = $rate->duration_minutes === $minutes ? $base : (int) round($base / $rate->duration_minutes * $minutes);

        $lighting = 0;
        if ($court->has_lighting && $court->lighting_surcharge > 0 && (int) $start->format('H') >= 19) {
            $lighting = (int) $court->lighting_surcharge;
        }

        return ['price' => $price + $lighting, 'rate' => $rate, 'member' => (bool) $isMember, 'lighting' => $lighting];
    }

    public function price(Court $court, CarbonInterface $start, int $minutes, ?User $user = null): int
    {
        return $this->quote($court, $start, $minutes, $user)['price'];
    }

    public function findRate(Court $court, CarbonInterface $start, int $minutes): ?Rate
    {
        $time = $start->format('H:i:s');
        $date = $start->format('Y-m-d');
        $weekday = $start->isoWeekday();

        $candidates = Rate::withoutGlobalScopes()
            ->where('club_id', $court->club_id)
            ->where('active', true)
            ->where(fn ($q) => $q->whereNull('court_id')->orWhere('court_id', $court->id))
            ->where(fn ($q) => $q->whereNull('valid_from')->orWhereDate('valid_from', '<=', $date))
            ->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', $date))
            ->where('starts_at', '<=', $time)
            ->where('ends_at', '>', $time)
            ->get()
            ->filter(fn (Rate $r) => in_array($weekday, array_map('intval', $r->weekdays ?? []), true));

        // Preferencia: cancha específica > general; duración exacta > otra duración.
        return $candidates->sortBy(fn (Rate $r) => [
            $r->court_id ? 0 : 1,
            $r->duration_minutes === $minutes ? 0 : 1,
            abs($r->duration_minutes - $minutes),
        ])->first();
    }
}
