import type { Category, Match, Option, Registration, StandingRow, Tournament } from '@/types';

/** Fila de la tabla individual (americano / mexicano). */
export interface IndividualRow {
    user_id: number;
    name: string;
    short: string;
    played: number;
    won: number;
    points_for: number;
    points_against: number;
    diff: number;
    position: number;
}

/** Pago vigente de una inscripción (para reembolsarlo desde la fila). */
export interface RegistrationPayment {
    id: number;
    amount: number;
    method: string | null;
    at: string;
}

export type AdminRegistration = Registration & { payments: RegistrationPayment[] };

/** Categoría tal como la entrega Admin\TournamentController@show. */
export interface CategoryData extends Category {
    registrations: AdminRegistration[];
    groups: { id: number; name: string; standings: StandingRow[] }[];
    individual: IndividualRow[];
    matches: Match[];
    has_draw: boolean;
    group_stage_done: boolean;
    has_knockout: boolean;
    spots_left: number;
    draws: { id: number; type: string; performer: string | null; at: string }[];
}

export type Options = Record<string, string>;

export interface ShowProps {
    tournament: Tournament;
    categories: CategoryData[];
    courts: { id: number; name: string }[];
    formats: Options;
    genders: Options;
    types: Options;
    statuses: Options;
    methods: Option[];
    public_url: string;
    tv_url: string;
}

export const ACTIVE_REG = ['pending', 'confirmed'];

/** Opciones de visita que no pierden el scroll ni el estado de la página. */
export const keep = { preserveScroll: true, preserveState: true } as const;
