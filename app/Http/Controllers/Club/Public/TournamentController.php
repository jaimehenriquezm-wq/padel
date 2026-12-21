<?php

namespace App\Http\Controllers\Club\Public;

use App\Enums\MatchStage;
use App\Enums\RegistrationStatus;
use App\Enums\TournamentType;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\RegistrationNotification;
use App\Services\ClubSetupService;
use App\Services\InterclubService;
use App\Services\PlayerCategoryService;
use App\Services\RankingService;
use App\Services\Tournament\AvailabilityService;
use App\Services\Tournament\EligibilityService;
use App\Services\Tournament\FormatPreviewService;
use App\Services\Tournament\MyMatchesService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\StandingsService;
use App\Support\CurrentClub;
use App\Support\PlayerCategory;
use App\Support\Present;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

/** Vista pública de torneos: cuadros, llaves, tablas, programación y resultados en vivo. */
class TournamentController extends Controller
{
    public function index(CurrentClub $current)
    {
        $all = Tournament::public()->with('categories')->orderByDesc('starts_on')->get();
        // Campeonatos que este club organiza en clubes externos (inscripciones abiertas o en juego).
        $partners = $current->get()->partnerClubs()->get()->keyBy('id');
        $elsewhere = $partners->isEmpty() ? collect() : Tournament::withoutGlobalScopes()->public()->with(['categories' => fn ($q) => $q->withoutGlobalScopes()])
            ->whereIn('club_id', $partners->keys())->whereIn('status', ['registration', 'in_progress'])->orderBy('starts_on')->get()
            ->map(fn ($t) => $this->card($t) + ['external' => [
                'url' => route('club.tournaments.show', ['club' => $partners[$t->club_id]->slug, 'tournament' => $t->slug]),
                'venue' => $partners[$t->club_id]->name,
            ]]);

        return Inertia::render('club/tournaments/index', [
            'groups' => [
                'live' => $all->where('status.value', 'in_progress')->values()->map(fn ($t) => $this->card($t)),
                'upcoming' => $all->where('status.value', 'registration')->sortBy('starts_on')->values()->map(fn ($t) => $this->card($t)),
                'finished' => $all->where('status.value', 'finished')->values()->map(fn ($t) => $this->card($t)),
                'elsewhere' => $elsewhere->values(),
            ],
        ]);
    }

    public function show(Tournament $tournament, StandingsService $standings, Request $request)
    {
        abort_unless($tournament->visibleTo($request->user()), 404);

        return Inertia::render('club/tournaments/show', $this->payload($tournament, $standings, $request->user()));
    }

    public function tv(Tournament $tournament, StandingsService $standings, Request $request)
    {
        abort_unless($tournament->visibleTo($request->user()), 404);

        return Inertia::render('club/tournaments/tv', $this->payload($tournament, $standings, null));
    }

    public function match(Tournament $tournament, TournamentMatch $match, Request $request)
    {
        abort_unless($match->category->tournament_id === $tournament->id && $tournament->visibleTo($request->user()), 404);
        $match->load(['court', 'group', 'category', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2', 'nextMatch']);

        $players = fn ($side) => collect($side === 1 ? [$match->t1p1, $match->t1p2] : [$match->t2p1, $match->t2p2])->filter()
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'category' => $u->membershipIn($tournament->club_id)?->category, 'photo' => $u->photoUrl()])->values();

        $h2h = TournamentMatch::where('id', '!=', $match->id)->whereNotNull('winner')
            ->where(fn ($q) => $q->where(fn ($w) => $w->where('team1_registration_id', $match->team1_registration_id)->where('team2_registration_id', $match->team2_registration_id))
                ->orWhere(fn ($w) => $w->where('team1_registration_id', $match->team2_registration_id)->where('team2_registration_id', $match->team1_registration_id)))
            ->whereNotNull('team1_registration_id')->get();

        return Inertia::render('club/tournaments/match', [
            'tournament' => Present::tournament($tournament),
            'category' => Present::category($match->category),
            'match' => Present::match($match) + [
                'players1' => $players(1),
                'players2' => $players(2),
                'started_at' => $match->started_at?->format('H:i'),
                'finished_at' => $match->finished_at?->format('H:i'),
                'duration' => $match->started_at && $match->finished_at ? (int) $match->started_at->diffInMinutes($match->finished_at) : null,
                'next' => $match->nextMatch ? ['id' => $match->nextMatch->id, 'label' => $match->nextMatch->roundLabel()] : null,
                'games' => ['t1' => $match->team1_games, 't2' => $match->team2_games],
            ],
            'head_to_head' => $h2h->count(),
        ]);
    }

    /** Inscripción en línea del jugador (paga en el club hasta que llegue Flow). */
    public function register(Request $request, Tournament $tournament, RegistrationService $service, ClubSetupService $setup, CurrentClub $current)
    {
        if ($request->user()->mustConfirmEmail()) {
            throw new BusinessRuleException('Confirma tu correo para inscribirte en línea: abre el enlace que te enviamos a '.$request->user()->email.'.');
        }
        if ($request->user()->missingPhoneFor($current->get())) {
            throw new BusinessRuleException('Falta tu teléfono: agrégalo en tu perfil para poder inscribirte.');
        }
        $data = $request->validate([
            'category_id' => ['required', 'integer'],
            // Pareja elegida en el buscador de jugadores del club (club.tournaments.partners).
            'partner_id' => ['nullable', 'integer'],
            'partner_email' => ['nullable', 'email'],
            'partner_name' => ['nullable', 'string', 'max:120'],
            'looking_for_partner' => ['boolean'],
            // Restricciones horarias opcionales: momentos en que la pareja no puede jugar.
            'unavailability' => ['nullable', 'array', 'max:'.AvailabilityService::MAX_ITEMS],
            'unavailability.*.date' => ['required', 'date'],
            'unavailability.*.from' => ['nullable', 'date_format:H:i'],
            'unavailability.*.to' => ['nullable', 'date_format:H:i'],
            // Primera inscripción en el club sin categoría: el jugador la declara («No sé» = vacío).
            'player_category' => ['nullable', Rule::in(PlayerCategory::options($current->get()))],
        ]);
        abort_unless($tournament->visibleTo($request->user()), 404);
        if ($request->user()->isBlockedIn($current->get())) {
            throw new BusinessRuleException('Tu cuenta está desactivada en este club. Habla con el club para reactivarla.');
        }
        $category = $tournament->categories()->findOrFail($data['category_id']);
        $me = $request->user();
        if (! $me->membershipIn($current->get())) {
            $setup->addMember($current->get(), $me, ['jugador']);
        }
        if (! empty($data['player_category'])) {
            app(PlayerCategoryService::class)->declare($current->get(), $me, $data['player_category']);
        }
        $partner = null;
        if (! empty($data['partner_email'])) {
            $email = mb_strtolower(trim($data['partner_email']));
            $partner = User::whereRaw('LOWER(email) = ?', [$email])->first();
            if ($tournament->require_accounts && ! $partner?->managesOwnAccount()) {
                throw new BusinessRuleException('Tu pareja todavía no tiene cuenta en la plataforma. Debe registrarse primero y después pueden inscribirse.');
            }
            $partner ??= User::create(['email' => $email, 'name' => trim((string) $data['partner_name']) ?: $email]);
            if (! $partner->membershipIn($current->get())) {
                $setup->addMember($current->get(), $partner, ['jugador']);
            }
        }
        if (! $partner && ! empty($data['partner_id'])) {
            $clubIds = array_values(array_filter([$current->get()->id, $current->get()->organizer_club_id]));
            $partner = User::whereKey($data['partner_id'])->whereKeyNot($me->id)
                ->whereHas('memberships', fn ($m) => $m->withoutGlobalScopes()->whereIn('club_id', $clubIds))->first();
            if (! $partner) {
                throw new BusinessRuleException('No encontramos a esa pareja entre los jugadores del club. Búscala de nuevo o invítala por correo.');
            }
            if ($tournament->require_accounts && ! $partner->managesOwnAccount()) {
                throw new BusinessRuleException("{$partner->name} todavía no activa su cuenta en la plataforma. Debe entrar al menos una vez para que puedan inscribirse.");
            }
            if (! $partner->membershipIn($current->get())) {
                $setup->addMember($current->get(), $partner, ['jugador']);
            }
        }
        if ($partner && $tournament->require_accounts && $partner->missingPhoneFor($current->get())) {
            throw new BusinessRuleException("A {$partner->name} le falta el teléfono en su perfil. Debe agregarlo para que puedan inscribirse.");
        }
        if (! $partner && empty($data['looking_for_partner']) && ! $category->isIndividual()) {
            throw new BusinessRuleException('Indica el correo de tu pareja o marca «busco pareja».');
        }
        $availability = app(AvailabilityService::class);
        $unavailability = $tournament->allow_unavailability ? $availability->normalizeForPlayer($tournament, $data['unavailability'] ?? []) : [];
        $reg = $service->register($category, $me, $partner, (bool) ($data['looking_for_partner'] ?? false), $me, staff: false);
        if ($unavailability) {
            $reg->update(['unavailability' => $unavailability]);
        }
        // Aviso a los dos: la pareja se entera de que la inscribieron (y puede avisar al club si no corresponde).
        foreach (array_filter([$reg->player1, $reg->player2]) as $p) {
            if ($p->email) {
                rescue(fn () => $p->notify(new RegistrationNotification($reg)), report: true);
            }
        }

        return back()->with('success', $reg->status->value === 'waitlist'
            ? 'La categoría está llena: quedaste en lista de espera.'
            : '¡Listo! Quedaste inscrito'.($reg->balance() > 0 ? '. La inscripción se paga en el club.' : '.'));
    }

    /** El jugador cambia sus restricciones horarias (mientras su categoría no tenga partidos programados). */
    public function availability(Request $request, Tournament $tournament, TournamentRegistration $registration, AvailabilityService $availability)
    {
        abort_unless($registration->category?->tournament_id === $tournament->id, 404);
        $data = $request->validate([
            'unavailability' => ['nullable', 'array', 'max:'.AvailabilityService::MAX_ITEMS],
            'unavailability.*.date' => ['required', 'date'],
            'unavailability.*.from' => ['nullable', 'date_format:H:i'],
            'unavailability.*.to' => ['nullable', 'date_format:H:i'],
        ]);
        $availability->updateBySelf($registration, $request->user(), $data['unavailability'] ?? []);

        return back()->with('success', 'Guardamos tus restricciones horarias.');
    }

    /** El jugador cancela su inscripción (antes del sorteo y sin pagos). */
    public function cancel(Request $request, Tournament $tournament, TournamentRegistration $registration, RegistrationService $service)
    {
        abort_unless($registration->category?->tournament_id === $tournament->id, 404);
        $service->cancelBySelf($registration, $request->user());

        return back()->with('success', 'Cancelaste tu inscripción.');
    }

    protected function card(Tournament $t): array
    {
        return Present::tournament($t) + ['categories' => $t->categories->map(fn ($c) => ['name' => $c->name, 'format' => $c->format->getLabel()])->all()];
    }

    protected function payload(Tournament $tournament, StandingsService $standings, ?User $viewer): array
    {
        $tournament->load(['categories.registrations.player1', 'categories.registrations.player2', 'categories.groups.registrations']);
        $matches = TournamentMatch::with(['court', 'group', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->whereIn('tournament_category_id', $tournament->categories->pluck('id'))
            ->orderBy('stage')->orderBy('round')->orderBy('position')->get();

        $open = $tournament->registrationOpen();
        $ranking = app(RankingService::class);
        $eligibility = app(EligibilityService::class);
        $categories = $tournament->categories->map(function ($c) use ($matches, $standings, $viewer, $open, $ranking, $eligibility, $tournament) {
            $cm = $matches->where('tournament_category_id', $c->id);
            $mine = $viewer ? $c->registrations->first(fn ($r) => in_array($viewer->id, $r->playerIds(), true)
                && ($r->isActive() || $r->status === RegistrationStatus::Waitlist)) : null;
            $drawn = $cm->isNotEmpty();
            // Jugadores de cada pareja, para enlazar sus perfiles públicos.
            $players = fn ($r) => $r ? collect([$r->player1, $r->player2])->filter()->map(fn ($u) => ['id' => $u->id, 'name' => $u->name])->values()->all() : [];
            $byReg = $c->registrations->keyBy('id');

            // array_merge (no +): 'rounds' de las rondas jugadas reemplaza al número de rondas de la categoría.
            return array_merge(Present::category($c), ['planned_rounds' => $c->rounds], [
                'teams' => $c->registrations->filter->isActive()->values()->map(fn ($r) => ['id' => $r->id, 'name' => $r->name(), 'full_name' => $r->fullName(), 'seed' => $r->seed, 'status' => $r->status->value, 'players' => $players($r)]),
                'waitlist' => $c->registrations->where('status.value', 'waitlist')->count(),
                'spots_left' => $c->spotsLeft(),
                'groups' => $c->groups->map(fn ($g) => ['id' => $g->id, 'name' => $g->name,
                    'standings' => array_map(fn ($row) => $row + ['players' => $players($byReg[$row['registration_id'] ?? 0] ?? null)], $standings->forGroup($g)),
                    'matches' => $cm->where('tournament_group_id', $g->id)->values()->map(fn ($m) => Present::match($m, false))]),
                'knockout' => $cm->where('stage', MatchStage::Knockout)->values()->map(fn ($m) => Present::match($m)),
                'consolation' => $cm->where('stage', MatchStage::Consolation)->values()->map(fn ($m) => Present::match($m)),
                'rounds' => $cm->where('stage', MatchStage::Americano)->groupBy('round')->map(fn ($g, $r) => ['round' => $r, 'matches' => $g->values()->map(fn ($m) => Present::match($m, false))])->values(),
                'individual' => $c->isIndividual() && $cm->isNotEmpty() ? $standings->individual($c) : [],
                'registration_open' => $open && ! $drawn,
                // Puntos de ranking del campeón con las parejas inscritas (escala por tamaño del club).
                'champion_points' => $ranking->championPoints($c),
                // «Cómo se juega» en una línea (inscripción por pasos).
                'how_to_play' => app(FormatPreviewService::class)->summary($c),
                // Si quien mira puede inscribirse en esta categoría (null = sí; texto = por qué no).
                'my_eligibility' => $viewer && $open && ! $drawn && ! $mine ? $eligibility->check($c, $viewer) : null,
                'my_registration' => $mine ? [
                    'id' => $mine->id, 'name' => $mine->name(), 'status' => $mine->status->getLabel(), 'balance' => $mine->balance(),
                    'waitlist' => $mine->status === RegistrationStatus::Waitlist,
                    // Puede cancelarla él mismo mientras no haya sorteo ni pagos.
                    'can_cancel' => ! $drawn && (int) $mine->paid === 0,
                    // Restricciones horarias: editables por el jugador mientras la categoría no tenga partidos programados.
                    'unavailability' => $mine->unavailability ?? [],
                    'unavailability_text' => app(AvailabilityService::class)->describe($mine->unavailability),
                    'can_edit_unavailability' => $tournament->allow_unavailability && ! $cm->contains(fn ($m) => $m->scheduled_at !== null),
                ] : null,
            ]);
        });

        $schedule = $matches->filter(fn ($m) => $m->scheduled_at)->sortBy('scheduled_at')->values()
            ->map(fn ($m) => Present::match($m) + ['category' => $tournament->categories->firstWhere('id', $m->tournament_category_id)?->name,
                'category_id' => $m->tournament_category_id]);

        return [
            ...($tournament->type === TournamentType::Interclub ? [
                'interclub_matches' => app(InterclubService::class)->present($tournament),
                'interclub_teams' => app(InterclubService::class)->presentTeams($tournament),
                'interclub_pairs' => app(InterclubService::class)->presentPairs($tournament),
                'standings' => app(InterclubService::class)->standings($tournament),
            ] : []),
            'tournament' => Present::tournament($tournament),
            'categories' => $categories,
            'schedule' => $schedule,
            'live_count' => $matches->where('status.value', 'in_play')->count(),
            // Jugador sin categoría en el club: se le pide al inscribirse (campo «player_category»).
            // «Mis partidos» de quien mira: próximo partido, rivales, resultados, grupo y llave.
            'my_matches' => $viewer ? app(MyMatchesService::class)->forTournament($tournament, $viewer) : [],
            'ask_category' => $viewer && $tournament->club->setting('ask_player_category') && ! filled($viewer->membershipIn($tournament->club_id)?->category),
            'category_options' => PlayerCategory::options($tournament->club),
            'category_groups' => PlayerCategory::groups($tournament->club),
            // Hora del servidor: los cronómetros de los americanos por tiempo se calculan con ella.
            'server_now' => now()->toIso8601String(),
            'progress' => [
                'played' => $matches->filter->isDone()->where('status.value', '!=', 'bye')->count(),
                'total' => $matches->where('status.value', '!=', 'bye')->count(),
            ],
        ];
    }
}
