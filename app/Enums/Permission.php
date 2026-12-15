<?php

namespace App\Enums;

/**
 * Catálogo de permisos del panel del club. Cada perfil del club es un conjunto de estos permisos.
 * Agregar un permiso: un caso aquí, su texto, su grupo y (si corresponde) sumarlo a los perfiles base en ProfileService.
 */
enum Permission: string
{
    use EnumHelpers;

    // Reservas
    case ReservationsView = 'reservations.view';
    case ReservationsManage = 'reservations.manage';
    case ReservationsCancel = 'reservations.cancel';
    case ReservationsDiscount = 'reservations.discount';

    // Caja y cobros
    case PaymentsCollect = 'payments.collect';
    case PaymentsRefund = 'payments.refund';
    case CashView = 'cash.view';
    case CashRegister = 'cash.register';
    case CashHandover = 'cash.handover';
    case CashConfirmHandovers = 'cash.confirm_handovers';
    case SalesCreate = 'sales.create';
    case ExpensesCreate = 'expenses.create';

    // Productos
    case ProductsManage = 'products.manage';
    case ProductsRestock = 'products.restock';

    // Jugadores
    case MembersView = 'members.view';
    case MembersManage = 'members.manage';
    case MembersProfiles = 'members.profiles';

    // Personal
    case ShiftsView = 'shifts.view';
    case ShiftsManage = 'shifts.manage';
    case ShiftsReport = 'shifts.report';

    // Torneos
    case TournamentsView = 'tournaments.view';
    case TournamentsManage = 'tournaments.manage';

    // Gestión
    case CoachesManage = 'coaches.manage';
    case SanctionsManage = 'sanctions.manage';
    case FinanceView = 'finance.view';
    case FinanceManage = 'finance.manage';
    case ReportsView = 'reports.view';

    // Club
    case CourtsManage = 'courts.manage';
    case ClubSettings = 'club.settings';
    case AuditView = 'audit.view';
    case ProfilesManage = 'profiles.manage';

    public function getLabel(): string
    {
        return match ($this) {
            self::ReservationsView => 'Ver la grilla y la lista de reservas',
            self::ReservationsManage => 'Crear, mover y cambiar el estado de reservas y turnos fijos',
            self::ReservationsCancel => 'Cancelar reservas',
            self::ReservationsDiscount => 'Aplicar descuentos y cortesías',
            self::PaymentsCollect => 'Cobrar reservas, inscripciones y consumos',
            self::PaymentsRefund => 'Reembolsar pagos',
            self::CashView => 'Ver la caja del día y los deudores',
            self::CashRegister => 'Abrir y cerrar la caja',
            self::CashHandover => 'Rendir el efectivo recibido',
            self::CashConfirmHandovers => 'Confirmar rendiciones de otros',
            self::SalesCreate => 'Registrar ventas de mesón',
            self::ExpensesCreate => 'Registrar gastos desde la caja',
            self::ProductsManage => 'Crear y editar productos, precios y ajustar el inventario',
            self::ProductsRestock => 'Ingresar mercadería (sumar stock)',
            self::MembersView => 'Ver jugadores y sus fichas',
            self::MembersManage => 'Crear y editar jugadores, enviar invitaciones',
            self::MembersProfiles => 'Asignar perfiles de personal a otras personas',
            self::ShiftsView => 'Ver la agenda de turnos',
            self::ShiftsManage => 'Crear y editar turnos, marcar asistencia',
            self::ShiftsReport => 'Ver el reporte de días trabajados',
            self::TournamentsView => 'Ver torneos (incluidos los no publicados)',
            self::TournamentsManage => 'Crear torneos, inscribir, sortear y cargar resultados',
            self::CoachesManage => 'Gestionar profesores, grupos y liquidaciones',
            self::SanctionsManage => 'Ver y aplicar sanciones',
            self::FinanceView => 'Ver finanzas: ingresos, gastos y ganancia',
            self::FinanceManage => 'Editar y eliminar gastos',
            self::ReportsView => 'Ver reportes y exportarlos',
            self::CourtsManage => 'Configurar canchas, tarifas y horarios',
            self::ClubSettings => 'Editar los datos y las políticas del club',
            self::AuditView => 'Ver el registro de auditoría',
            self::ProfilesManage => 'Crear y editar perfiles y permisos',
        };
    }

    public function getColor(): string
    {
        return $this->sensitive() ? 'danger' : 'gray';
    }

    public function group(): string
    {
        return match (true) {
            str_starts_with($this->value, 'reservations.') => 'Reservas',
            str_starts_with($this->value, 'payments.'), str_starts_with($this->value, 'cash.'),
            str_starts_with($this->value, 'sales.'), str_starts_with($this->value, 'expenses.') => 'Caja y cobros',
            str_starts_with($this->value, 'products.') => 'Productos y stock',
            str_starts_with($this->value, 'members.') => 'Jugadores',
            str_starts_with($this->value, 'shifts.') => 'Turnos del personal',
            str_starts_with($this->value, 'tournaments.') => 'Torneos',
            in_array($this, [self::CoachesManage, self::SanctionsManage], true) => 'Profesores y sanciones',
            in_array($this, [self::FinanceView, self::FinanceManage, self::ReportsView], true) => 'Finanzas y reportes',
            default => 'Configuración del club',
        };
    }

    /** Permisos delicados: dinero ajeno, datos financieros o control de accesos. Se destacan en la pantalla. */
    public function sensitive(): bool
    {
        return in_array($this, [self::PaymentsRefund, self::CashConfirmHandovers, self::FinanceView, self::FinanceManage,
            self::MembersProfiles, self::ProfilesManage, self::ClubSettings, self::ReservationsDiscount], true);
    }

    /** Permisos que exigen otro para tener sentido (p. ej. editar exige ver). */
    public function requires(): array
    {
        return match ($this) {
            self::ReservationsManage, self::ReservationsCancel, self::ReservationsDiscount => [self::ReservationsView],
            self::CashRegister, self::CashHandover, self::CashConfirmHandovers, self::SalesCreate, self::ExpensesCreate => [self::CashView],
            self::MembersManage, self::MembersProfiles => [self::MembersView],
            self::ShiftsManage, self::ShiftsReport => [self::ShiftsView],
            self::TournamentsManage => [self::TournamentsView],
            self::FinanceManage => [self::FinanceView],
            default => [],
        };
    }

    /** @return array<string> */
    public static function all(): array
    {
        return array_map(fn (self $p) => $p->value, self::cases());
    }

    /** Catálogo agrupado para la pantalla de perfiles. */
    public static function catalog(?array $only = null): array
    {
        $groups = [];
        foreach (self::cases() as $p) {
            if ($only !== null && ! in_array($p->value, $only, true)) {
                continue;
            }
            $groups[$p->group()][] = ['value' => $p->value, 'label' => $p->getLabel(), 'sensitive' => $p->sensitive(),
                'requires' => array_values(array_filter(array_map(fn (self $r) => $r->value, $p->requires()), fn ($r) => $only === null || in_array($r, $only, true)))];
        }

        return array_map(fn ($name, $items) => ['group' => $name, 'permissions' => $items], array_keys($groups), $groups);
    }
}
