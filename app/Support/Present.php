<?php

namespace App\Support;

use App\Models\Court;
use App\Models\CourtBlock;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\Sale;
use App\Models\Sanction;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\MatchPlayersService;
use App\Services\Tournament\AvailabilityService;

/** Convierte modelos en arreglos para las páginas (una sola forma por entidad). */
class Present
{
    public static function enum($enum): ?array
    {
        return $enum ? ['value' => $enum->value, 'label' => $enum->getLabel(), 'color' => $enum->getColor()] : null;
    }

    public static function court(Court $c): array
    {
        return [
            'id' => $c->id, 'name' => $c->name, 'sort' => $c->sort, 'indoor' => $c->indoor, 'wall_type' => $c->wall_type?->value,
            'is_single' => $c->is_single, 'surface' => $c->surface, 'has_lighting' => $c->has_lighting,
            'lighting_surcharge' => $c->lighting_surcharge, 'status' => self::enum($c->status), 'durations' => $c->durations,
            'description' => $c->description, 'summary' => $c->description(),
        ];
    }

    public static function userBrief(?User $u): ?array
    {
        return $u ? ['id' => $u->id, 'name' => $u->name, 'short' => $u->shortName(), 'phone' => $u->phone, 'email' => $u->email] : null;
    }

    public static function reservation(Reservation $r): array
    {
        return [
            'id' => $r->id,
            'court_id' => $r->court_id,
            'court' => $r->court?->name,
            'starts_at' => $r->starts_at->toIso8601String(),
            'ends_at' => $r->ends_at->toIso8601String(),
            'date' => $r->starts_at->format('Y-m-d'),
            'start' => $r->starts_at->format('H:i'),
            'end' => $r->ends_at->format('H:i'),
            'minutes' => $r->minutes(),
            'holder' => $r->holderName(),
            'holder_phone' => $r->holderPhone(),
            'whatsapp' => WhatsApp::reservation($r),
            'user' => self::userBrief($r->user),
            'type' => self::enum($r->type),
            'status' => self::enum($r->status),
            'list_price' => $r->list_price,
            'discount' => $r->discount,
            'discount_reason' => $r->discount_reason,
            'total' => $r->total,
            'amount_due' => $r->amountDue(),
            'paid' => $r->paid,
            'balance' => $r->balance(),
            'coach' => self::userBrief($r->coach),
            'coach_amount' => $r->coach_amount,
            'series_id' => $r->series_id,
            'notes' => $r->notes,
            'cancel_reason' => $r->cancel_reason,
            'participants' => $r->relationLoaded('participants') ? $r->participants->map(fn ($p) => ['id' => $p->id, 'name' => $p->displayName(), 'user_id' => $p->user_id, 'slot' => $p->slot])->all() : [],
            'capacity' => $r->capacity(),
            'missing' => $r->relationLoaded('participants') ? app(MatchPlayersService::class)->missing($r) : null,
            'created_by' => $r->creator?->name,
            'created_at' => $r->created_at?->format('d/m/Y H:i'),
        ];
    }

    /** Cupos de jugadores con lo que debe y ha pagado cada uno (detalle de la reserva). */
    public static function slots(Reservation $r): ?array
    {
        $slots = app(MatchPlayersService::class)->slots($r);

        return $slots ? array_map(fn ($s) => [
            'slot' => $s['slot'],
            'player' => $s['participant'] ? [
                'id' => $s['participant']->id, 'name' => $s['participant']->displayName(), 'user_id' => $s['participant']->user_id,
                'phone' => $s['participant']->user?->phone ?? $s['participant']->phone, 'guest' => ! $s['participant']->user_id,
                'is_member' => $s['participant']->user_id ? (bool) $s['participant']->user?->membershipIn($r->club)?->isActiveMember() : false,
            ] : null,
            'base' => $s['base'], 'discount' => $s['discount'], 'discount_reason' => $s['participant']?->discount_reason,
            'due' => $s['due'], 'paid' => $s['paid'], 'covered' => $s['covered'], 'balance' => $s['balance'],
        ], $slots) : null;
    }

    public static function block(CourtBlock $b): array
    {
        return [
            'id' => $b->id, 'court_id' => $b->court_id, 'start' => $b->starts_at->format('H:i'), 'end' => $b->ends_at->format('H:i'),
            'starts_at' => $b->starts_at->toIso8601String(), 'ends_at' => $b->ends_at->toIso8601String(),
            'reason' => self::enum($b->reason), 'notes' => $b->notes, 'tournament_id' => $b->tournament_id,
        ];
    }

    public static function payment(Payment $p): array
    {
        return [
            'id' => $p->id, 'amount' => $p->amount, 'method' => self::enum($p->method), 'status' => self::enum($p->status),
            'paid_at' => $p->paid_at->format('d/m/Y H:i'), 'time' => $p->paid_at->format('H:i'),
            'concept' => $p->concept(), 'group' => $p->conceptGroup(), 'payer' => $p->user?->name,
            'received_by' => $p->receiver?->name, 'notes' => $p->notes,
        ];
    }

    public static function sale(Sale $s): array
    {
        return [
            'id' => $s->id, 'concept' => $s->concept, 'quantity' => $s->quantity, 'unit_price' => $s->unit_price,
            'total' => $s->total, 'paid' => $s->paid, 'balance' => $s->balance(),
            'customer' => $s->customerName(), 'user' => self::userBrief($s->user), 'seller' => $s->seller?->name,
            'sold_at' => $s->sold_at->format('d/m/Y H:i'), 'date' => $s->sold_at->format('Y-m-d'),
        ];
    }

    public static function expense(Expense $e): array
    {
        return [
            'id' => $e->id, 'category' => self::enum($e->category), 'kind' => self::enum($e->kind), 'description' => $e->description,
            'amount' => $e->amount, 'method' => self::enum($e->method), 'spent_on' => $e->spent_on->format('Y-m-d'),
            'created_by' => $e->creator?->name, 'from_cash' => $e->cash_register_id !== null, 'is_settlement' => $e->coach_settlement_id !== null,
        ];
    }

    public static function sanction(Sanction $s): array
    {
        return [
            'id' => $s->id, 'user' => self::userBrief($s->user), 'type' => self::enum($s->type), 'scope' => self::enum($s->scope),
            'reason' => self::enum($s->reason), 'description' => $s->description,
            'starts_at' => $s->starts_at->format('d/m/Y'), 'ends_at' => $s->ends_at?->format('d/m/Y'),
            'status' => $s->statusLabel(), 'active' => $s->isActive(), 'summary' => $s->summary(),
            'applied_by' => $s->applier?->name, 'lifted_at' => $s->lifted_at?->format('d/m/Y'), 'lift_reason' => $s->lift_reason,
            'lifted_by' => $s->lifter?->name, 'created_at' => $s->created_at->format('d/m/Y H:i'),
        ];
    }

    public static function tournament(Tournament $t): array
    {
        return [
            'id' => $t->id, 'name' => $t->name, 'slug' => $t->slug, 'type' => self::enum($t->type), 'status' => self::enum($t->status),
            'description' => $t->description, 'starts_on' => $t->starts_on->format('Y-m-d'), 'ends_on' => $t->ends_on?->format('Y-m-d'),
            'date_range' => $t->dateRange(), 'registration_closes_at' => $t->registration_closes_at?->format('Y-m-d\TH:i'),
            'registration_open' => $t->registrationOpen(), 'is_public' => $t->is_public, 'awards_ranking' => $t->awards_ranking,
            'ranking_multiplier' => (int) ($t->ranking_multiplier ?? 100),
            'is_home' => $t->is_home === null ? null : (bool) $t->is_home, 'matches_per_pair' => (int) ($t->matches_per_pair ?? 2),
            'prizes' => $t->prizes, 'rules' => $t->rules, 'cover' => $t->coverUrl(), 'venue' => $t->venue,
            'allow_unavailability' => (bool) $t->allow_unavailability, 'days' => $t->days(), 'payment_info' => $t->payment_info,
            'require_accounts' => (bool) ($t->require_accounts ?? true),
            'unavailability_mode' => $t->unavailability_mode ?? 'simple', 'unavailability_until' => $t->unavailability_until?->format('Y-m-d\TH:i'),
        ];
    }

    public static function category(TournamentCategory $c): array
    {
        return [
            'id' => $c->id, 'name' => $c->name, 'full_name' => $c->fullName(), 'level' => $c->level, 'gender' => self::enum($c->gender),
            'mixed_levels' => $c->mixed_levels,
            'format' => self::enum($c->format), 'capacity' => $c->capacity, 'price' => $c->price, 'group_size' => $c->group_size,
            'qualifiers_per_group' => $c->qualifiers_per_group, 'has_consolation' => $c->has_consolation, 'rounds' => $c->rounds,
            'match_format' => array_merge(TournamentCategory::DEFAULT_MATCH_FORMAT, $c->match_format ?? []),
            'status' => $c->status, 'is_individual' => $c->isIndividual(), 'is_points' => $c->isPointsBased(),
        ];
    }

    public static function registration(TournamentRegistration $r): array
    {
        return [
            'id' => $r->id, 'name' => $r->name(), 'full_name' => $r->fullName(), 'player1' => self::userBrief($r->player1),
            'player2' => self::userBrief($r->player2), 'seed' => $r->seed, 'status' => self::enum($r->status),
            'looking_for_partner' => $r->looking_for_partner, 'price' => $r->price, 'discount' => (int) $r->discount,
            'discount_reason' => $r->discount_reason, 'amount_due' => $r->amountDue(), 'paid' => $r->paid, 'balance' => $r->balance(),
            'notes' => $r->notes, 'created_at' => $r->created_at->format('d/m/Y'),
            'unavailability' => $r->unavailability ?? [],
            'unavailability_text' => app(AvailabilityService::class)->describe($r->unavailability),
        ] + ($r->relationLoaded('extras') ? [
            'extras' => $r->extras->map(fn (Sale $s) => ['id' => $s->id, 'concept' => $s->concept, 'quantity' => $s->quantity, 'total' => $s->total,
                'paid' => (int) $s->paid, 'balance' => $s->balance(), 'user_id' => $s->user_id, 'player' => $s->customer_name])->values(),
            'extras_due' => (int) $r->extras->sum(fn (Sale $s) => $s->balance()),
        ] : []);
    }

    public static function match(TournamentMatch $m, bool $withRound = true): array
    {
        return [
            'id' => $m->id,
            'stage' => $m->stage->value,
            'round' => $m->round,
            'position' => $m->position,
            'round_label' => $withRound ? $m->roundLabel() : null,
            'group' => $m->group?->name,
            'team1' => ['name' => $m->teamName(1), 'players' => $m->playerIds(1), 'registration_id' => $m->team1_registration_id,
                'full' => $m->team1?->fullName() ?: collect([$m->t1p1?->name, $m->t1p2?->name])->filter()->implode(' / ')],
            'team2' => ['name' => $m->teamName(2), 'players' => $m->playerIds(2), 'registration_id' => $m->team2_registration_id,
                'full' => $m->team2?->fullName() ?: collect([$m->t2p1?->name, $m->t2p2?->name])->filter()->implode(' / ')],
            // «Cancha 1 · Club Norte» si es una cancha temporal de otro club.
            'court' => $m->court?->label(),
            'court_id' => $m->court_id,
            'venue' => $m->court?->venue,
            // Americanos: «Cancha N» que rota por ronda (o la cancha real asignada a ese número).
            'court_number' => $m->court_number,
            'court_label' => $m->courtLabel(),
            'started_at' => $m->started_at?->toIso8601String(),
            'finished_at' => $m->finished_at?->toIso8601String(),
            'is_draw' => $m->isDraw(),
            'scheduled_at' => $m->scheduled_at?->toIso8601String(),
            'day' => $m->scheduled_at?->translatedFormat('D j M'),
            'time' => $m->scheduled_at?->format('H:i'),
            'status' => self::enum($m->status),
            'score' => $m->score ?? [],
            'score_line' => $m->scoreLine(),
            'winner' => $m->winner,
            'next_match_id' => $m->next_match_id,
            'notes' => $m->notes,
            'done' => $m->isDone(),
            'ready' => (bool) ($m->playerIds(1) && $m->playerIds(2)),
        ];
    }
}
