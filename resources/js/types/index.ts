import { LucideIcon } from 'lucide-react';

export interface BreadcrumbItem {
    title: string;
    href: string;
}

export interface NavItem {
    title: string;
    url: string;
    icon?: LucideIcon | null;
    isActive?: boolean;
}

export interface NavGroup {
    title: string;
    items: NavItem[];
}

export interface User {
    id: number;
    name: string;
    email: string | null;
    phone?: string | null;
    is_superadmin?: boolean;
    email_verified?: boolean;
    avatar?: string;
    /** Foto de perfil (users.photo_path); null = iniciales. */
    photo?: string | null;
    email_verified_at?: string | null;
    [key: string]: unknown;
}

export type RoleValue = 'superadmin' | 'dueno' | 'admin' | 'recepcion' | 'organizador' | 'profesor' | 'jugador';

export interface Auth {
    user: User | null;
    roles: RoleValue[];
    permissions: string[];
    profile_label?: string | null;
    staff_clubs: { name: string; slug: string }[];
}

export interface ClubInfo {
    id: number;
    name: string;
    slug: string;
    logo: string | null;
    cover: string | null;
    color: string | null;
    description: string | null;
    phone: string | null;
    whatsapp: string | null;
    whatsapp_url: string | null;
    email: string | null;
    website: string | null;
    instagram: string | null;
    instagram_url: string | null;
    facebook: string | null;
    address: string | null;
    city: string | null;
    commune: string | null;
    maps_url: string | null;
    online_booking: boolean;
    category_groups?: CategoryGroup[];
    /** Arrienda canchas, pero la reserva se hace por WhatsApp. */
    booking_by_whatsapp?: boolean;
    /** Modalidad: «full» (todo Padelea) o «tournaments» (solo campeonatos). */
    edition: 'full' | 'tournaments';
    /** Club Padelea que organiza los campeonatos de este club externo. */
    organizer: { name: string; slug: string } | null;
    /** La persona puede dar de alta clubes externos desde este club. */
    can_partner: boolean;
}

export interface SharedData {
    name: string;
    auth: Auth;
    club: ClubInfo | null;
    flash: { success: string | null; error: string | null };
    ziggy: { location: string; [key: string]: unknown };
    errors: Record<string, string>;
    [key: string]: unknown;
}

/** Enum serializado por App\Support\Present::enum */
export interface EnumValue<T extends string = string> {
    value: T;
    label: string;
    color: string; // success | danger | warning | info | gray | primary
}

export interface Option {
    value: string;
    label: string;
}

/** Escala de categorías del club, de la mejor a la más baja. */
export interface CategoryGroup {
    name: string;
    gender: 'any' | 'male' | 'female';
    levels: string[];
}

export interface UserBrief {
    id: number;
    name: string;
    short: string;
    phone: string | null;
    email: string | null;
}

export interface Court {
    id: number;
    name: string;
    sort: number;
    indoor: boolean;
    wall_type: string | null;
    is_single: boolean;
    surface: string | null;
    has_lighting: boolean;
    lighting_surcharge: number;
    status: EnumValue;
    durations: number[];
    description: string | null;
    summary: string;
}

export interface Reservation {
    id: number;
    court_id: number;
    court: string | null;
    starts_at: string;
    ends_at: string;
    date: string;
    start: string;
    end: string;
    minutes: number;
    holder: string;
    holder_phone: string | null;
    whatsapp: string | null;
    user: UserBrief | null;
    type: EnumValue;
    status: EnumValue;
    list_price: number;
    discount: number;
    discount_reason: string | null;
    total: number;
    amount_due: number;
    paid: number;
    balance: number;
    coach: UserBrief | null;
    coach_amount: number;
    series_id: number | null;
    notes: string | null;
    cancel_reason: string | null;
    participants: { id: number; name: string; user_id: number | null; slot: number | null }[];
    /** Cupos de jugadores (4 en dobles); null en clases y torneos. */
    capacity: number | null;
    missing: number | null;
    slots?: PlayerSlot[] | null;
    can?: { manage: boolean; discount: boolean; collect: boolean; refund?: boolean };
    created_by: string | null;
    created_at: string | null;
    payments?: Payment[];
}

export interface CourtBlockData {
    id: number;
    court_id: number;
    start: string;
    end: string;
    starts_at: string;
    ends_at: string;
    reason: EnumValue;
    notes: string | null;
    tournament_id: number | null;
}

export interface Payment {
    id: number;
    amount: number;
    method: EnumValue;
    status: EnumValue;
    paid_at: string;
    time: string;
    concept: string;
    group: string;
    payer: string | null;
    received_by: string | null;
    notes: string | null;
    /** Jugador de la cancha al que corresponde el pago. */
    player?: string | null;
    /** En reservas: cupo del jugador (1 = titular, también los pagos sin jugador) y si es de la cancha o un consumo. */
    slot?: number;
    kind?: 'court' | 'extra';
}

export interface Sanction {
    id: number;
    user: UserBrief;
    type: EnumValue;
    scope: EnumValue;
    reason: EnumValue;
    description: string;
    starts_at: string;
    ends_at: string | null;
    status: string;
    active: boolean;
    summary: string;
    applied_by: string | null;
    lifted_at: string | null;
    lift_reason: string | null;
    lifted_by: string | null;
    created_at: string;
}

export interface Tournament {
    id: number;
    name: string;
    slug: string;
    type: EnumValue;
    status: EnumValue;
    description: string | null;
    starts_on: string;
    ends_on: string | null;
    date_range: string;
    registration_closes_at: string | null;
    registration_open: boolean;
    is_public: boolean;
    awards_ranking: boolean;
    /** Porcentaje de los puntos de ranking que entrega (100 normal, 200 puntos dobles). */
    ranking_multiplier?: number;
    /** Interclub: se juega de local (true) o de visita (false). */
    is_home?: boolean | null;
    /** Interclub: partidos que juega cada pareja. */
    matches_per_pair?: number;
    prizes: string | null;
    rules: string | null;
    cover: string | null;
    /** Lugar o dirección donde se juega. */
    venue?: string | null;
    /** Las parejas pueden indicar restricciones horarias al inscribirse. */
    allow_unavailability?: boolean;
    /** Los dos jugadores deben tener cuenta propia para inscribirse en línea. */
    require_accounts?: boolean;
    /** simple = el jugador sólo marca «no puedo AM» o «no puedo PM»; flexible = franjas y rangos exactos. */
    unavailability_mode?: 'simple' | 'flexible';
    /** Desde este momento (YYYY-MM-DDTHH:mm) el jugador no puede poner restricciones. Null = sin límite. */
    unavailability_until?: string | null;
    /** Días del torneo (YYYY-MM-DD). */
    days?: string[];
    /** Cómo se paga la inscripción (lo ve el jugador al inscribirse). */
    payment_info?: string | null;
}

/** Restricción horaria de una inscripción: «no podemos jugar». from/to nulos = todo el día. */
export type Unavailability = {
    date: string;
    from: string | null;
    to: string | null;
};

export interface MatchFormat {
    sets: number;
    games_per_set: number;
    golden_point: boolean;
    super_tiebreak: boolean;
    tiebreak_points?: number;
    americano_points?: number;
    /** Americanos: 'points' (a N puntos) o 'time' (rondas por tiempo). */
    mode?: 'points' | 'time';
    minutes?: number;
    /** Canchas reales elegidas al sortear un americano: «Cancha 1» es la primera. */
    court_ids?: number[];
}

/** Mixtos: categorías permitidas de cada lado (lista vacía = todas). */
export type MixedLevels = {
    men: string[];
    women: string[];
};

export interface Category {
    mixed_levels?: MixedLevels | null;
    id: number;
    name: string;
    full_name: string;
    level: string | null;
    gender: EnumValue;
    format: EnumValue;
    /** null = sin cupo. */
    capacity: number | null;
    price: number;
    group_size: number;
    qualifiers_per_group: number;
    has_consolation: boolean;
    rounds: number | null;
    match_format: MatchFormat;
    status: string;
    is_individual: boolean;
    is_points: boolean;
}

export interface Registration {
    id: number;
    name: string;
    full_name: string;
    player1: UserBrief | null;
    player2: UserBrief | null;
    seed: number | null;
    status: EnumValue;
    looking_for_partner: boolean;
    price: number;
    /** Rebaja aplicada (CLP) y su motivo. */
    discount?: number;
    discount_reason?: string | null;
    /** Valor menos la rebaja. */
    amount_due?: number;
    /** Consumos anotados a la pareja (bebidas, grips…). */
    extras?: {
        id: number;
        concept: string;
        quantity: number;
        total: number;
        paid: number;
        balance: number;
        user_id: number | null;
        player: string | null;
    }[];
    extras_due?: number;
    paid: number;
    balance: number;
    notes: string | null;
    created_at: string;
    unavailability?: Unavailability[];
    /** «No puede: jue 18 (todo el día), sáb 20 antes de 12:00» */
    unavailability_text?: string | null;
}

export interface MatchTeam {
    name: string;
    players: number[];
    registration_id: number | null;
    full: string;
}

export interface Match {
    id: number;
    stage: 'group' | 'knockout' | 'consolation' | 'americano';
    round: number;
    position: number;
    round_label: string | null;
    group: string | null;
    team1: MatchTeam;
    team2: MatchTeam;
    court: string | null;
    court_id: number | null;
    /** Club o lugar de la cancha, si es una cancha temporal de otro club. */
    venue?: string | null;
    /** Americanos: número de cancha que rota por ronda. */
    court_number?: number | null;
    /** Cancha a mostrar: la programada o «Cancha N». */
    court_label?: string | null;
    started_at?: string | null;
    finished_at?: string | null;
    /** Terminó sin ganador (americano por tiempo). */
    is_draw?: boolean;
    scheduled_at: string | null;
    day: string | null;
    time: string | null;
    status: EnumValue;
    score: [number | null, number | null][];
    score_line: string;
    winner: 1 | 2 | null;
    next_match_id: number | null;
    notes: string | null;
    done: boolean;
    ready: boolean;
    category?: string;
}

export interface StandingRow {
    registration_id?: number;
    user_id?: number;
    name: string;
    played: number;
    won: number;
    lost: number;
    sets_for?: number;
    sets_against?: number;
    games_for: number;
    games_against: number;
    points: number;
    position: number;
    qualified?: boolean;
    /** Integrantes de la pareja (páginas públicas: enlazan al perfil del jugador). */
    players?: PlayerLink[];
    [key: string]: unknown;
}

/** Jugador con enlace a su perfil público (club.players.show). */
export interface PlayerLink {
    id: number;
    name: string;
    photo?: string | null;
}

/** Puntos de ranking que recibe el campeón de una categoría según las parejas inscritas. */
export interface ChampionPoints {
    points: number;
    base: number;
    percent: number;
    teams: number;
    /** Porcentaje del torneo: 100 normal, 200 puntos dobles. */
    multiplier?: number;
}

export interface RankingRow {
    position: number;
    user_id: number;
    name: string;
    category: string | null;
    photo?: string | null;
    points: number;
    tournaments: number;
    [key: string]: unknown;
}

export interface Paginated<T> {
    data: T[];
    links: { url: string | null; label: string; active: boolean }[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
}

export interface Sale {
    id: number;
    concept: string;
    quantity: number;
    unit_price: number;
    total: number;
    paid: number;
    balance: number;
    customer: string;
    user: UserBrief | null;
    seller: string | null;
    sold_at: string;
    date: string;
}

export type PlayerSlot = {
    slot: number;
    player: { id: number; name: string; user_id: number | null; phone: string | null; guest: boolean; is_member: boolean } | null;
    base: number;
    discount: number;
    discount_reason: string | null;
    due: number;
    paid: number;
    /** Cubierto por un pago a la reserva completa. */
    covered: number;
    balance: number;
    /** Consumos por cobrar de este jugador. */
    extras_due?: number;
};
