import type { InterclubMatch, InterclubPair, InterclubTeam, Standings } from '@/components/padel/interclub';
import type { Category, Match, Option, Registration, StandingRow, Tournament } from '@/types';

/** Fila de la tabla individual (americano / mexicano). */
export interface IndividualRow {
    user_id: number;
    name: string;
    short: string;
    played: number;
    won: number;
    drawn?: number;
    points_for: number;
    points_against: number;
    diff: number;
    position: number;
}

/** Pago vigente de una inscripción (para reembolsarlo desde la fila). */
export interface RegistrationPayment {
    id: number;
    amount: number;
    user_id?: number | null;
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
    /** Grupos + llave: cuántos clasificados, cuántos pasan directo y cuántos juegan la previa. */
    knockout_preview: { qualifiers: number; byes: number; playing: number; first_round: string; bye_round: string | null; text: string } | null;
    /** Orden de desempates en uso (el de la categoría o el por defecto del formato). */
    tiebreakers: string[];
    /** null = sin cupo. */
    spots_left: number | null;
    /** Puntos de ranking del campeón con los inscritos actuales (escala por tamaño del club). */
    champion_points?: { points: number; base: number; percent: number; teams: number; multiplier?: number } | null;
    draws: { id: number; type: string; performer: string | null; at: string }[];
}

export type Options = Record<string, string>;

/** Planilla de programación: partidos por día y hasta cuándo va la fase de grupos. */
export interface ScheduleSummary {
    total: number;
    scheduled: number;
    days: { date: string; label: string; count: number; from: string; to: string; groups: number; knockout: number }[];
    groups_end: string | null;
    groups_end_at: string | null;
    unscheduled_groups: number;
    unscheduled_knockout: number;
}

/** Choques de restricciones de un grupo: parejas con restricciones y partidos con ninguno o muy pocos horarios posibles. */
export interface GroupRestrictions {
    group: string;
    pairs: { id: number; name: string; text: string }[];
    matches: { id: number; label: string; options: number }[];
}

/** Producto del club para anotar consumos. stock null = no lleva stock. */
export type CatalogProduct = { id: number; name: string; price: number; stock: number | null };

export interface ShowProps {
    tournament: Tournament;
    /** Interclub: equipos, partidos cargados a mano y tabla por equipo. */
    interclub_teams?: InterclubTeam[];
    interclub_pairs?: InterclubPair[];
    interclub_matches?: InterclubMatch[];
    standings?: Standings;
    products?: CatalogProduct[];
    categories: CategoryData[];
    /** Categoría de juego de cada inscrito, por id de jugador. */
    player_categories?: Record<string, string | null>;
    /** Canchas del club y canchas temporales de otros clubes («Cancha 1 · Club Norte»). */
    courts: { id: number; name: string; venue?: string | null }[];
    /** Canchas de otros clubes agregadas a este torneo. */
    venue_courts?: { id: number; name: string; venue: string | null; matches: number }[];
    /** Últimas opciones de programación (o las por defecto). */
    schedule_options?: {
        court_ids: number[];
        days: { date: string; from: string; to: string }[];
        slot_minutes: number;
        rest_minutes: number;
        category_ids: number[] | null;
        free_blocks: { date: string; from: string; to: string }[];
        groups_until?: string | null;
    };
    schedule_summary?: ScheduleSummary;
    /** Por id de categoría. */
    restriction_report?: Record<string, GroupRestrictions[]>;
    /** Partidos que quedaron sin horario en la última programación, con sugerencias. */
    schedule_report?:
        | {
              match_id: number;
              label: string;
              suggestions: { type: 'ask' | 'swap' | 'outside'; text: string; apply: Record<string, string | number | boolean> }[] | null;
          }[]
        | null;
    formats: Options;
    genders: Options;
    types: Options;
    statuses: Options;
    methods: Option[];
    public_url: string;
    tv_url: string;
    /** Hora del servidor, para los cronómetros de los americanos por tiempo. */
    server_now?: string;
}

export const ACTIVE_REG = ['pending', 'confirmed'];

/** Opciones de visita que no pierden el scroll ni el estado de la página. */
export const keep = { preserveScroll: true, preserveState: true } as const;

/** Lo que corresponde a cada jugador de la pareja (la mitad del valor) y cuánto ha pagado cada uno. */
export function perPlayer(reg: Registration & { payments?: RegistrationPayment[] }) {
    const players = [reg.player1, reg.player2].filter((p): p is NonNullable<typeof p> => !!p);
    if (players.length < 2) return [];
    const due = reg.amount_due ?? reg.price;
    return players.map((p, i) => {
        const share = i === 0 ? Math.ceil(due / 2) : Math.floor(due / 2);
        const paid = (reg.payments ?? []).filter((x) => x.user_id === p.id).reduce((s, x) => s + x.amount, 0);
        return { id: p.id, name: p.name, short: p.name.split(' ')[0], share, paid, owes: Math.max(0, share - paid) };
    });
}
