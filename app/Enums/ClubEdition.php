<?php

namespace App\Enums;

use App\Enums\Permission as P;

/**
 * Modalidad del club: qué parte de Padelea usa. Acota los permisos de todos sus perfiles: así el menú,
 * las rutas y la pantalla de perfiles muestran solo lo que el club tiene. (La columna «plan» es otra cosa: el nombre comercial que se cobra.)
 */
enum ClubEdition: string
{
    use EnumHelpers;

    case Full = 'full';
    case Tournaments = 'tournaments';

    public function getLabel(): string
    {
        return match ($this) {
            self::Full => 'Completo',
            self::Tournaments => 'Solo torneos',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Full => 'primary',
            self::Tournaments => 'warning',
        };
    }

    public function description(): string
    {
        return match ($this) {
            self::Full => 'Reservas, caja, productos, torneos, profesores, finanzas y reportes.',
            self::Tournaments => 'Para clubes que no usan Padelea en el día a día: organizan sus campeonatos (inscripciones, cuadros, resultados en vivo, TV y ranking) sin reservas, caja ni productos.',
        };
    }

    /** Permisos que la modalidad permite. */
    public function permissions(): array
    {
        return match ($this) {
            self::Full => P::all(),
            self::Tournaments => array_map(fn (P $p) => $p->value, [
                P::TournamentsView, P::TournamentsManage,
                P::MembersView, P::MembersManage, P::MembersProfiles,
                P::PaymentsCollect, P::PaymentsRefund, P::SanctionsManage,
                P::CourtsManage, P::ClubSettings, P::AuditView, P::ProfilesManage,
            ]),
        };
    }

    /** Reservas de cancha (grilla interna y reserva en línea de los jugadores). */
    public function hasBookings(): bool
    {
        return $this === self::Full;
    }

    public static function optionsWithDescription(): array
    {
        return array_map(fn (self $p) => ['value' => $p->value, 'label' => $p->getLabel(), 'description' => $p->description()], self::cases());
    }
}
