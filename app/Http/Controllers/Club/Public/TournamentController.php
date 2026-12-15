<?php

namespace App\Http\Controllers\Club\Public;

use App\Enums\MatchStage;
use App\Enums\RegistrationStatus;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\Tournament;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\RegistrationNotification;
use App\Services\ClubSetupService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\StandingsService;
use App\Support\CurrentClub;
use App\Support\Present;
use Illuminate\Http\Request;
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
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'category' => $u->membershipIn($tournament->club_id)?->category])->values();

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
        $data = $request->validate([
            'category_id' => ['required', 'integer'],
            'partner_email' => ['nullable', 'email'],
            'partner_name' => ['nullable', 'string', 'max:120'],
            'looking_for_partner' => ['boolean'],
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
        $partner = null;
        if (! empty($data['partner_email'])) {
            $email = mb_strtolower(trim($data['partner_email']));
            $partner = User::whereRaw('LOWER(email) = ?', [$email])->first()
                ?? User::create(['email' => $email, 'name' => trim((string) $data['partner_name']) ?: $email]);
            if (! $partner->membershipIn($current->get())) {
                $setup->addMember($current->get(), $partner, ['jugador']);
            }
        }
        if (! $partner && empty($data['looking_for_partner']) && ! $category->isIndividual()) {
            throw new BusinessRuleException('Indica el correo de tu pareja o marca «busco pareja».');
        }
        $reg = $service->register($category, $me, $partner, (bool) ($data['looking_for_partner'] ?? false), $me, staff: false);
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
        $categories = $tournament->categories->map(function ($c) use ($matches, $standings, $viewer, $open) {
            $cm = $matches->where('tournament_category_id', $c->id);
            $mine = $viewer ? $c->registrations->first(fn ($r) => in_array($viewer->id, $r->playerIds(), true)
                && ($r->isActive() || $r->status === RegistrationStatus::Waitlist)) : null;
            $drawn = $cm->isNotEmpty();

            // array_merge (no +): 'rounds' de las rondas jugadas reemplaza al número de rondas de la categoría.
            return array_merge(Present::category($c), ['planned_rounds' => $c->rounds], [
                'teams' => $c->registrations->filter->isActive()->values()->map(fn ($r) => ['id' => $r->id, 'name' => $r->name(), 'full_name' => $r->fullName(), 'seed' => $r->seed, 'status' => $r->status->value]),
                'waitlist' => $c->registrations->where('status.value', 'waitlist')->count(),
                'spots_left' => $c->spotsLeft(),
                'groups' => $c->groups->map(fn ($g) => ['id' => $g->id, 'name' => $g->name, 'standings' => $standings->forGroup($g),
                    'matches' => $cm->where('tournament_group_id', $g->id)->values()->map(fn ($m) => Present::match($m, false))]),
                'knockout' => $cm->where('stage', MatchStage::Knockout)->values()->map(fn ($m) => Present::match($m)),
                'consolation' => $cm->where('stage', MatchStage::Consolation)->values()->map(fn ($m) => Present::match($m)),
                'rounds' => $cm->where('stage', MatchStage::Americano)->groupBy('round')->map(fn ($g, $r) => ['round' => $r, 'matches' => $g->values()->map(fn ($m) => Present::match($m, false))])->values(),
                'individual' => $c->isIndividual() && $cm->isNotEmpty() ? $standings->individual($c) : [],
                'registration_open' => $open && ! $drawn,
                'my_registration' => $mine ? [
                    'id' => $mine->id, 'name' => $mine->name(), 'status' => $mine->status->getLabel(), 'balance' => $mine->balance(),
                    'waitlist' => $mine->status === RegistrationStatus::Waitlist,
                    // Puede cancelarla él mismo mientras no haya sorteo ni pagos.
                    'can_cancel' => ! $drawn && (int) $mine->paid === 0,
                ] : null,
            ]);
        });

        $schedule = $matches->filter(fn ($m) => $m->scheduled_at)->sortBy('scheduled_at')->values()
            ->map(fn ($m) => Present::match($m) + ['category' => $tournament->categories->firstWhere('id', $m->tournament_category_id)?->name,
                'category_id' => $m->tournament_category_id]);

        return [
            'tournament' => Present::tournament($tournament),
            'categories' => $categories,
            'schedule' => $schedule,
            'live_count' => $matches->where('status.value', 'in_play')->count(),
            'progress' => [
                'played' => $matches->filter->isDone()->where('status.value', '!=', 'bye')->count(),
                'total' => $matches->where('status.value', '!=', 'bye')->count(),
            ],
        ];
    }
}
