<?php

namespace App\Support;

use App\Models\Club;
use App\Models\Reservation;
use App\Models\User;

/** Enlaces wa.me con el mensaje ya armado para que el personal lo envíe desde su teléfono. */
class WhatsApp
{
    /** Normaliza un teléfono chileno a formato internacional sin «+» (56912345678). */
    public static function number(?string $phone): ?string
    {
        $digits = preg_replace('/\D/', '', (string) $phone);
        if ($digits === '') {
            return null;
        }
        $digits = ltrim($digits, '0');
        if (strlen($digits) === 8) {
            return '569'.$digits;
        }
        if (strlen($digits) === 9) {
            return '56'.$digits;
        }

        return strlen($digits) >= 10 ? $digits : null;
    }

    public static function link(?string $phone, string $message): ?string
    {
        $number = self::number($phone);

        return $number ? 'https://wa.me/'.$number.'?text='.rawurlencode($message) : null;
    }

    public static function reservation(Reservation $r, ?Club $club = null): ?string
    {
        $club ??= app(CurrentClub::class)->get() ?? $r->club;
        $when = $r->starts_at->translatedFormat('l j \d\e F').' de '.$r->starts_at->format('H:i').' a '.$r->ends_at->format('H:i');
        $hello = 'Hola '.self::firstName($r->holderName()).', te escribimos de '.$club->name.'.';

        if ($r->isCancelled()) {
            $text = "{$hello} Tu reserva del {$when} en {$r->court?->name} quedó cancelada.";
            if ($r->cancellation_charge > 0) {
                $text .= ' Por cancelar fuera de plazo corresponde un cargo de '.Money::clp($r->cancellation_charge).'.';
            }

            return self::link($r->holderPhone(), $text);
        }

        $text = "{$hello} Te confirmamos tu reserva: {$r->court?->name}, {$when}. Valor: ".Money::clp($r->total).'.';
        if ($r->balance() > 0 && $r->starts_at->isFuture()) {
            $text .= ' Se paga en el club.';
        } elseif ($r->balance() > 0) {
            $text .= ' Queda un saldo pendiente de '.Money::clp($r->balance()).'.';
        }
        if ($r->starts_at->isFuture()) {
            $text .= ' Si no puedes asistir, avísanos con al menos '.$club->setting('free_cancel_hours').' horas. ¡Te esperamos!';
        }

        return self::link($r->holderPhone(), $text);
    }

    public static function member(User $u, Club $club, int $balance = 0): ?string
    {
        $text = 'Hola '.self::firstName($u->name).', te escribimos de '.$club->name.'.';
        if ($balance > 0) {
            $text .= ' Te recordamos que tienes un saldo pendiente de '.Money::clp($balance).'; puedes pagarlo en tu próxima visita.';
        } else {
            $text .= ' Puedes reservar cancha e inscribirte en los torneos en '.route('club.home', ['club' => $club->slug]).'.';
        }

        return self::link($u->phone, $text);
    }

    protected static function firstName(string $name): string
    {
        return explode(' ', trim($name))[0] ?: $name;
    }
}
