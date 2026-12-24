<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\CategoryFormat;
use App\Enums\CategoryGender;
use App\Enums\MatchStage;
use App\Enums\PaymentMethod;
use App\Enums\Permission;
use App\Enums\Role;
use App\Enums\TournamentStatus;
use App\Enums\TournamentType;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ClubMembership;
use App\Models\Court;
use App\Models\Draw;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\RegistrationNotification;
use App\Notifications\TournamentMatchesNotification;
use App\Services\ClubSetupService;
use App\Services\InterclubService;
use App\Services\ParticipationService;
use App\Services\PaymentService;
use App\Services\RankingService;
use App\Services\ReservationExtrasService;
use App\Services\Tournament\AvailabilityService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Services\Tournament\StandingsService;
use App\Services\Tournament\SuggestionService;
use App\Services\Tournament\TournamentAdminService;
use App\Services\Tournament\TournamentNotifier;
use App\Support\CurrentClub;
use App\Support\Money;
use App\Support\PlayerCategory;
use App\Support\Present;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

class TournamentController extends Controller
{
    public function index()
    {
        return Inertia::render('admin/tournaments/index', [
            'tournaments' => Tournament::withCount('categories')->orderByDesc('starts_on')->get()->map(fn ($t) => Present::tournament($t) + [
                'categories_count' => $t->categories_count,
                'registrations' => $t->registrations()->whereIn('tournament_registrations.status', ['pending', 'confirmed'])->count(),
            ]),
            'types' => TournamentType::options(),
        ]);
    }

    /** Quiénes participan en los eventos del año (torneos, americanos, interclubes), de más a menos. */
    public function participation(Request $request, ParticipationService $participation, CurrentClub $current)
    {
        $club = $current->get();
        $year = max(2000, min(2100, $request->integer('anio', (int) now()->format('Y'))));
        $type = TournamentType::tryFrom((string) $request->query('tipo'))?->value;

        return Inertia::render('admin/tournaments/participation', [
            'rows' => $participation->table($club, $year, $type),
            'year' => $year,
            'type' => $type,
            'years' => $participation->years($club),
            'types' => TournamentType::options(),
        ]);
    }

    public function store(Request $request)
    {
        $t = Tournament::create($this->validated($request) + ['organizer_id' => $request->user()->id, 'status' => TournamentStatus::Registration]);

        return redirect()->route('admin.tournaments.show', $t)->with('success', 'Torneo creado. Agrega sus categorías.');
    }

    public function show(Tournament $tournament, StandingsService $standings, DrawService $draws)
    {
        $tournament->load(['categories.registrations.player1', 'categories.registrations.player2', 'categories.registrations.payments', 'categories.registrations.extras', 'categories.groups.registrations']);
        $matches = TournamentMatch::with(['court', 'group', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->whereIn('tournament_category_id', $tournament->categories->pluck('id'))
            ->orderBy('stage')->orderBy('round')->orderBy('position')->get();

        $categories = $tournament->categories->map(function (TournamentCategory $c) use ($matches, $standings, $draws) {
            $catMatches = $matches->where('tournament_category_id', $c->id);
            $groups = $c->groups->map(fn ($g) => ['id' => $g->id, 'name' => $g->name, 'standings' => $standings->forGroup($g)]);

            return Present::category($c) + [
                'registrations' => $c->registrations->sortBy(fn ($r) => [$r->status->value === 'withdrawn' ? 1 : 0, $r->seed ?? 999, $r->id])
                    ->values()->map(fn ($r) => Present::registration($r) + [
                        'payments' => $r->payments->where('status.value', 'paid')->values()->map(fn ($p) => [
                            'id' => $p->id, 'amount' => (int) $p->amount, 'user_id' => $p->user_id, 'method' => $p->method?->getLabel(), 'at' => $p->created_at->format('d/m/Y H:i'),
                        ]),
                    ]),
                'groups' => $groups,
                'individual' => $c->isIndividual() && $catMatches->isNotEmpty() ? $standings->individual($c) : [],
                'matches' => $catMatches->values()->map(fn ($m) => Present::match($m)),
                'has_draw' => $catMatches->isNotEmpty(),
                'group_stage_done' => $c->format === CategoryFormat::GroupsKnockout && $standings->groupStageFinished($c),
                'has_knockout' => $catMatches->where('stage', MatchStage::Knockout)->isNotEmpty(),
                'knockout_preview' => $draws->knockoutPreview($c),
                'tiebreakers' => $c->tiebreakerOrder(),
                'spots_left' => $c->spotsLeft(),
                'champion_points' => app(RankingService::class)->championPoints($c),
                'draws' => Draw::with('performer')->where('tournament_category_id', $c->id)->latest()->get()
                    ->map(fn ($d) => ['id' => $d->id, 'type' => $d->type, 'performer' => $d->performer?->name, 'at' => $d->created_at->format('d/m/Y H:i')]),
            ];
        });

        return Inertia::render('admin/tournaments/show', [
            'tournament' => Present::tournament($tournament),
            'categories' => $categories,
            // Categoría de cada inscrito (para la tabla «Inscritos»): user_id => categoría.
            'player_categories' => (object) ClubMembership::where('club_id', $tournament->club_id)
                ->whereIn('user_id', $tournament->categories->flatMap->registrations->flatMap(fn ($r) => [$r->player1_id, $r->player2_id])->filter()->unique())
                ->pluck('category', 'user_id')->all(),
            // Canchas del club y canchas temporales de otros clubes agregadas a este torneo.
            'courts' => $this->tournamentCourts($tournament),
            'venue_courts' => $tournament->venueCourts()->withCount('tournamentMatches')->get()
                ->map(fn (Court $c) => ['id' => $c->id, 'name' => $c->name, 'venue' => $c->venue, 'matches' => $c->tournament_matches_count]),
            'schedule_options' => app(SchedulingService::class)->options($tournament),
            // Planilla: partidos por día y hasta cuándo va la fase de grupos.
            'schedule_summary' => app(SchedulingService::class)->summary($tournament),
            // Choques de restricciones por categoría y grupo (con las jornadas guardadas).
            'restriction_report' => app(SchedulingService::class)->restrictionReport($tournament),
            // Resultado de la última programación: partidos que quedaron sin horario y sus sugerencias.
            'schedule_report' => session('schedule_report'),
            'formats' => CategoryFormat::options(),
            'genders' => CategoryGender::options(),
            'types' => TournamentType::options(),
            // «Finalizado» no se elige a mano: se llega con «Finalizar», que asigna los puntos de ranking.
            'statuses' => $tournament->status === TournamentStatus::Finished
                ? TournamentStatus::options()
                : array_diff_key(TournamentStatus::options(), [TournamentStatus::Finished->value => true]),
            // Catálogo para anotar consumos (bebidas, grips…) a los jugadores.
            'products' => request()->user()->hasPermission(Permission::PaymentsCollect)
                ? Product::with('stockSource')->where('active', true)->orderBy('name')->get()
                    ->map(fn ($p) => ['id' => $p->id, 'name' => $p->name, 'price' => (int) $p->price, 'stock' => $p->availableStock()])->values()
                : [],
            'methods' => collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values(),
            'public_url' => route('club.tournaments.show', $tournament),
            'tv_url' => route('club.tournaments.tv', $tournament),
            'server_now' => now()->toIso8601String(),
            ...($tournament->type === TournamentType::Interclub ? [
                'interclub_matches' => app(InterclubService::class)->present($tournament),
                'interclub_teams' => app(InterclubService::class)->presentTeams($tournament),
                'interclub_pairs' => app(InterclubService::class)->presentPairs($tournament),
                'standings' => app(InterclubService::class)->standings($tournament),
            ] : []),
        ]);
    }

    public function update(Request $request, Tournament $tournament, RankingService $ranking)
    {
        $data = $this->validated($request) + $request->validate(['status' => ['required', Rule::enum(TournamentStatus::class)]]);
        $wasFinished = $tournament->status === TournamentStatus::Finished;
        if (! $wasFinished && $data['status'] === TournamentStatus::Finished->value) {
            throw new BusinessRuleException('Para finalizar el torneo usa el botón «Finalizar»: así se asignan los puntos de ranking.');
        }
        DB::transaction(function () use ($tournament, $data, $wasFinished, $ranking) {
            $tournament->update($data);
            if ($wasFinished && $tournament->status !== TournamentStatus::Finished) {
                $ranking->revoke($tournament);
            }
        });

        return back()->with('success', $wasFinished && $tournament->status !== TournamentStatus::Finished
            ? 'Torneo reabierto. Se quitaron sus puntos de ranking; se asignarán de nuevo al finalizarlo.'
            : 'Torneo actualizado.');
    }

    /** Vuelve a calcular los puntos de ranking de un torneo finalizado (p. ej. tras corregir un resultado). */
    public function recalculate(Tournament $tournament, RankingService $ranking)
    {
        if ($tournament->status !== TournamentStatus::Finished) {
            throw new BusinessRuleException('Los puntos se calculan al finalizar el torneo.');
        }
        $n = $ranking->award($tournament);

        return back()->with('success', $tournament->awards_ranking ? "Puntos recalculados para {$n} jugadores." : 'Este torneo no suma puntos al ranking.');
    }

    public function close(Tournament $tournament, RankingService $ranking)
    {
        $pending = $tournament->matches()->whereNotIn('tournament_matches.status', ['finished', 'walkover', 'retired', 'bye'])->count();
        if ($pending) {
            return back()->with('error', "Faltan {$pending} partidos por jugar.");
        }
        $n = $ranking->closeTournament($tournament);

        return back()->with('success', $tournament->awards_ranking
            ? "Torneo finalizado. Se asignaron puntos de ranking a {$n} jugadores."
            : 'Evento finalizado. Queda en el historial con su nómina y pagos.');
    }

    public function schedule(Request $request, Tournament $tournament, SchedulingService $scheduler)
    {
        $data = $this->scheduleOptions($request);
        $pending = TournamentMatch::withoutGlobalScopes()->whereIn('tournament_category_id', $tournament->categories()->pluck('id'))
            ->whereNull('scheduled_at')->pluck('id');
        $r = $scheduler->plan($tournament, $data);
        // Cada jugador con un partido recién programado recibe un correo con sus horarios.
        $sent = app(TournamentNotifier::class)->notify($tournament,
            TournamentMatch::withoutGlobalScopes()->whereIn('id', $pending)->whereNotNull('scheduled_at')->get(), TournamentMatchesNotification::SCHEDULE);

        $msg = "Se programaron {$r['scheduled']} partidos.".($sent ? " Se avisó por correo a {$sent} jugadores." : '');
        if ($r['unscheduled']) {
            $msg .= " Quedaron {$r['unscheduled']} sin horario: revisa las sugerencias en «Partidos sin horario».";
        }

        return back()->with('success', $msg)->with('schedule_report', $r['unplaced']);
    }

    /** Prueba la programación sin guardar: cuántos caben y hasta cuándo quedaría (JSON). */
    public function simulateSchedule(Request $request, Tournament $tournament, SchedulingService $scheduler)
    {
        return response()->json($scheduler->simulate($tournament, $this->scheduleOptions($request)));
    }

    /** Planilla de la programación para Excel: un partido por fila. */
    public function scheduleSheet(Tournament $tournament)
    {
        $rows = TournamentMatch::withoutGlobalScopes()->with(['category', 'group', 'court', 'team1', 'team2'])
            ->whereIn('tournament_category_id', $tournament->categories()->pluck('id'))
            ->where('status', '!=', 'bye')->get()
            ->sortBy(fn ($m) => [$m->scheduled_at ? 0 : 1, $m->scheduled_at?->timestamp ?? 0, $m->court?->sort ?? 0]);
        $availability = app(AvailabilityService::class);
        $out = fopen('php://temp', 'r+');
        fwrite($out, "\xEF\xBB\xBF"); // BOM: Excel abre bien los tildes
        fputcsv($out, ['Día', 'Hora', 'Cancha', 'Categoría', 'Fase', 'Grupo / ronda', 'Pareja 1', 'Pareja 2', 'Resultado', 'Restricciones'], ';');
        foreach ($rows as $m) {
            $restr = collect([$m->team1, $m->team2])->filter(fn ($r) => $r?->unavailability)
                ->map(fn ($r) => $r->name().': '.$availability->describe($r->unavailability))->implode(' | ');
            fputcsv($out, [
                $m->scheduled_at ? $availability->dayLabel($m->scheduled_at->toDateString()) : 'Sin horario',
                $m->scheduled_at?->format('H:i') ?? '',
                $m->courtLabel() ?? '',
                $m->category?->name, $m->stage->getLabel(), $m->group?->name ?? $m->roundLabel(),
                $m->teamName(1), $m->teamName(2), $m->isDone() ? $m->scoreLine() : '', $restr,
            ], ';');
        }
        rewind($out);
        $csv = stream_get_contents($out);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="programacion-'.$tournament->slug.'.csv"',
        ]);
    }

    /** Cambia dos parejas de grupo (para resolver choques de restricciones). */
    public function swapPairs(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $data = $request->validate(['a' => ['required', 'integer'], 'b' => ['required', 'integer']]);
        $draws->swapPairs($category, $data['a'], $data['b'], $request->user());

        return back()->with('success', 'Parejas cambiadas de grupo. Si ya estaban programadas, conservan el horario: revisa que les sirva.');
    }

    protected function scheduleOptions(Request $request): array
    {
        $range = fn (string $key, bool $required) => [
            $key => [$required ? 'required' : 'nullable', 'array', $required ? 'min:1' : 'min:0', 'max:60'],
            "{$key}.*.date" => ['required', 'date'],
            "{$key}.*.from" => ['required', 'date_format:H:i'],
            "{$key}.*.to" => ['required', 'date_format:H:i'],
        ];

        return $request->validate([
            'court_ids' => ['required', 'array', 'min:1'],
            'court_ids.*' => ['integer'],
            'slot_minutes' => ['required', 'integer', 'min:15', 'max:180'],
            'rest_minutes' => ['nullable', 'integer', 'min:0', 'max:180'],
            'category_ids' => ['nullable', 'array'],
            'category_ids.*' => ['integer'],
            'groups_until' => ['nullable', 'date_format:Y-m-d H:i'],
            ...$range('days', true),
            ...$range('free_blocks', false),
        ], [
            'days.required' => 'Agrega al menos una jornada.',
            'days.*.from.date_format' => 'Indica la hora de inicio de cada jornada.',
            'days.*.to.date_format' => 'Indica la hora de término de cada jornada.',
            'groups_until.date_format' => 'Indica el día y la hora tope de la fase de grupos.',
        ]);
    }

    /** Sugerencias para un partido sin horario, con las últimas opciones de programación del torneo (JSON). */
    public function suggestions(TournamentMatch $match, SchedulingService $scheduler, SuggestionService $suggester)
    {
        $tournament = $match->category->tournament;
        if (! $scheduler->schedulable($match)) {
            return response()->json(['suggestions' => [], 'message' => 'Este partido ya tiene horario o no se juega.']);
        }
        $board = $scheduler->board($tournament);

        return response()->json(['suggestions' => $suggester->forMatch($board, $match)]);
    }

    /** Aplica una sugerencia: asignar un turno (con «lo acordé» si era una restricción) o intercambiar con otro partido. */
    public function applySuggestion(Request $request, TournamentMatch $match, SchedulingService $scheduler)
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(['assign', 'swap'])],
            'court_id' => ['required', 'integer'],
            'scheduled_at' => ['required', 'date'],
            'minutes' => ['nullable', 'integer', 'min:15', 'max:300'],
            'force' => ['boolean'],
            'other_match_id' => ['required_if:kind,swap', 'nullable', 'integer'],
            'other_court_id' => ['required_if:kind,swap', 'nullable', 'integer'],
            'other_scheduled_at' => ['required_if:kind,swap', 'nullable', 'date'],
        ]);
        if ($data['kind'] === 'swap') {
            $other = TournamentMatch::findOrFail($data['other_match_id']);
            $scheduler->swap($match, $other, (int) $data['other_court_id'], $data['other_scheduled_at']);
            $this->notifyMatches([$match, $other], TournamentMatchesNotification::CHANGE);

            return back()->with('success', 'Listo: se intercambiaron los horarios.');
        }
        $wasScheduled = (bool) $match->scheduled_at;
        $scheduler->assign($match, (int) $data['court_id'], $data['scheduled_at'], $data['minutes'] ?? null, (bool) ($data['force'] ?? false));
        $this->notifyMatches([$match], $wasScheduled ? TournamentMatchesNotification::CHANGE : TournamentMatchesNotification::SCHEDULE);

        return back()->with('success', 'Partido programado.');
    }

    /** Agrega una cancha de otro club que sólo existe para este torneo. */
    public function storeVenueCourt(Request $request, Tournament $tournament, SchedulingService $scheduler)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'venue' => ['required', 'string', 'max:120'],
        ], ['venue.required' => 'Indica el club o lugar donde está la cancha.']);
        $court = $scheduler->addVenueCourt($tournament, $data['name'], $data['venue']);

        return back()->with('success', "Cancha agregada: {$court->label()}. Sólo se usa en este torneo.");
    }

    public function destroyVenueCourt(Tournament $tournament, int $court, SchedulingService $scheduler)
    {
        $model = $tournament->venueCourts()->findOrFail($court);
        $scheduler->removeVenueCourt($model);

        return back()->with('success', 'Cancha quitada del torneo.');
    }

    public function storeCategory(Request $request, Tournament $tournament)
    {
        $tournament->categories()->create($this->validatedCategory($request) + ['club_id' => $tournament->club_id]);

        return back()->with('success', 'Categoría agregada.');
    }

    public function updateCategory(Request $request, TournamentCategory $category)
    {
        $data = $this->validatedCategory($request);
        if ($category->matches()->exists()) {
            unset($data['format'], $data['group_size']);
        }
        if (isset($data['match_format'])) {
            // Conserva lo que el formulario no envía (p. ej. las canchas elegidas al sortear el americano).
            $data['match_format'] = array_merge($category->match_format ?? [], array_filter($data['match_format'], fn ($v) => $v !== null));
        }
        $category->update($data);

        return back()->with('success', 'Categoría actualizada.');
    }

    public function destroyCategory(TournamentCategory $category)
    {
        if ($category->registrations()->whereIn('status', ['pending', 'confirmed', 'waitlist'])->exists()) {
            return back()->with('error', 'La categoría tiene inscritos; retíralos antes de eliminarla.');
        }
        if ($category->registrations()->whereHas('payments', fn ($q) => $q->where('status', 'paid'))->exists()) {
            return back()->with('error', 'Hay inscripciones retiradas con pagos vigentes: reembólsalos desde la fila de cada inscripción y vuelve a intentarlo.');
        }
        // Las retiradas sin pagos vigentes se eliminan junto con la categoría.
        $category->delete();

        return back()->with('success', 'Categoría eliminada.');
    }

    public function register(Request $request, TournamentCategory $category, RegistrationService $service, PaymentService $payments)
    {
        $data = $request->validate([
            'player1_id' => ['required', 'integer', 'exists:users,id'],
            'player2_id' => ['nullable', 'integer', 'exists:users,id', 'different:player1_id'],
            'looking_for_partner' => ['boolean'],
            'pay_amount' => ['nullable', 'integer', 'min:0', 'max:'.(int) $category->price],
            'pay_method' => ['nullable', 'required_with:pay_amount', Rule::enum(PaymentMethod::class)],
            'pay_user' => ['nullable', 'integer'],
            'notes' => ['nullable', 'string', 'max:255'],
        ], ['pay_amount.max' => 'El pago no puede superar el valor de la inscripción.']);
        $pay = (int) ($data['pay_amount'] ?? 0);
        if ($pay > 0) {
            abort_unless($request->user()->hasPermission('payments.collect'), 403);
        }
        $player1 = $this->selectablePlayer($category, (int) $data['player1_id']);
        $player2 = isset($data['player2_id']) ? $this->selectablePlayer($category, (int) $data['player2_id']) : null;

        // Inscripción y pago van juntos: si el pago falla, no queda una inscripción a medias.
        $reg = DB::transaction(function () use ($service, $payments, $category, $player1, $player2, $data, $pay, $request) {
            $reg = $service->register($category, $player1, $player2, (bool) ($data['looking_for_partner'] ?? false), $request->user(), staff: true, notes: $data['notes'] ?? null);
            if ($pay > 0) {
                $payments->registerForRegistration($reg, $pay, $data['pay_method'], $request->user(), $data['pay_user'] ?? null);
            }

            return $reg;
        });
        // Quien se inscribe queda como jugador del club (p. ej. un jugador del club organizador en un club externo).
        $club = $category->club;
        foreach (array_filter([$reg->player1, $reg->player2]) as $p) {
            if (! $p->membershipIn($club)) {
                app(ClubSetupService::class)->addMember($club, $p, [Role::Player->value]);
            }
        }
        foreach (array_filter([$reg->player1, $reg->player2]) as $p) {
            if ($p->email) {
                rescue(fn () => $p->notify(new RegistrationNotification($reg)), report: true);
            }
        }

        return back()->with('success', $reg->status->value === 'waitlist' ? 'Categoría llena: quedó en lista de espera.' : 'Inscripción registrada.');
    }

    public function pairSingles(Request $request, TournamentCategory $category, RegistrationService $service)
    {
        $pairs = $service->pairSingles($category, $request->boolean('balanced'), $request->user());
        $skipped = $service->skipped
            ? ' Quedaron sin pareja por su categoría: '.implode(', ', $service->skipped).'.'
            : '';

        return back()->with('success', 'Se armaron '.count($pairs).' parejas.'.$skipped);
    }

    public function draw(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $data = $request->validate([
            'court_ids' => ['nullable', 'array'],
            'court_ids.*' => ['integer', Rule::exists('courts', 'id')->where('club_id', $category->club_id)],
        ]);
        $draws->generate($category, $request->user(), $request->integer('courts') ?: null, $data['court_ids'] ?? []);
        $sent = app(TournamentNotifier::class)->notify($category->tournament, app(TournamentNotifier::class)->categoryMatches($category->id), TournamentMatchesNotification::DRAW);

        return back()->with('success', 'Sorteo realizado y cuadro publicado.'.($sent ? " Se avisó por correo a {$sent} jugadores." : ''));
    }

    /** Sortea de una vez todas las categorías sin cuadro. */
    public function drawAll(Request $request, Tournament $tournament, DrawService $draws)
    {
        $result = $draws->generateAll($tournament, $request->user());
        $notifier = app(TournamentNotifier::class);
        $sent = 0;
        foreach ($result['done'] as $category) {
            $sent += $notifier->notify($tournament, $notifier->categoryMatches($category->id), TournamentMatchesNotification::DRAW);
        }
        $msg = $result['done'] ? 'Sorteadas: '.collect($result['done'])->pluck('name')->implode(', ').'.' : 'No se sorteó ninguna categoría.';
        if ($result['skipped']) {
            $msg .= ' Sin sortear: '.collect($result['skipped'])->map(fn ($why, $name) => "{$name} ({$why})")->implode('; ');
        }
        if ($sent) {
            $msg .= " Se avisó por correo a {$sent} jugadores.";
        }

        return back()->with($result['done'] ? 'success' : 'error', $msg);
    }

    public function resetDraw(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->reset($category, $request->user());

        return back()->with('success', 'Cuadro borrado. Puedes volver a sortear.');
    }

    public function knockout(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->generateKnockoutFromGroups($category, $request->user());
        $sent = app(TournamentNotifier::class)->notify($category->tournament,
            app(TournamentNotifier::class)->categoryMatches($category->id, ['knockout', 'consolation'])->filter(fn ($m) => $m->playerIds(1) && $m->playerIds(2)),
            TournamentMatchesNotification::NEXT);

        return back()->with('success', 'Llave final generada con los clasificados.'.($sent ? " Se avisó por correo a {$sent} jugadores." : ''));
    }

    public function nextRound(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->nextMexicanoRound($category, $request->user(), $request->integer('courts') ?: null);

        return back()->with('success', 'Siguiente ronda generada según la tabla.');
    }

    /** Americano por tiempo: pone en juego la ronda y arranca el cronómetro. */
    public function startRound(TournamentCategory $category, int $round, MatchResultService $results)
    {
        $n = $results->startRound($category, $round);

        return back()->with('success', "Ronda {$round} en juego: {$n} ".($n === 1 ? 'partido' : 'partidos').'. ¡Corre el cronómetro!');
    }

    public function resetKnockout(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->resetKnockout($category, $request->user());

        return back()->with('success', 'Llave final borrada. Corrige los grupos y vuelve a generarla.');
    }

    public function withdraw(Request $request, TournamentRegistration $registration, RegistrationService $service)
    {
        $service->withdraw($registration, $request->input('reason'));

        return back()->with('success', 'Inscripción retirada.');
    }

    public function payRegistration(Request $request, TournamentRegistration $registration, PaymentService $payments)
    {
        $data = $request->validate(['amount' => ['required', 'integer', 'min:1'], 'method' => ['required', Rule::enum(PaymentMethod::class)],
            'user_id' => ['nullable', 'integer']]);
        $done = $payments->registerForRegistration($registration, $data['amount'], $data['method'], $request->user(), $data['user_id'] ?? null);

        return back()->with('success', count($done) > 1 ? 'Pago registrado: la mitad a cada jugador.' : 'Pago de inscripción registrado.');
    }

    /** Anota un consumo (producto del club) a un jugador de la pareja. */
    public function addRegistrationExtra(Request $request, TournamentRegistration $registration, ReservationExtrasService $extras)
    {
        $data = $request->validate(['product_id' => ['required', 'integer'], 'quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'player' => ['required', 'integer', Rule::in([1, 2])]]);
        $sale = $extras->addToRegistration($registration, $data['product_id'], $data['quantity'], (int) $data['player'], $request->user());

        return back()->with('success', "Anotado: {$sale->quantity} × {$sale->concept} a {$sale->customer_name}.");
    }

    public function removeRegistrationExtra(Request $request, TournamentRegistration $registration, Sale $sale, ReservationExtrasService $extras)
    {
        $extras->removeFromRegistration($registration, $sale, $request->user());

        return back()->with('success', 'Consumo quitado.');
    }

    /** Cobra los consumos pendientes de la pareja (o de uno de sus jugadores). */
    public function payRegistrationExtras(Request $request, TournamentRegistration $registration, ReservationExtrasService $extras)
    {
        $data = $request->validate(['method' => ['required', Rule::enum(PaymentMethod::class)], 'user_id' => ['nullable', 'integer']]);
        $total = $extras->payRegistrationExtras($registration, $data['method'], $request->user(), $data['user_id'] ?? null);

        return back()->with('success', 'Consumos cobrados: '.Money::clp($total).'.');
    }

    public function voidRegistrationExtraPayment(Request $request, TournamentRegistration $registration, Sale $sale, ReservationExtrasService $extras)
    {
        $extras->voidRegistrationExtraPayment($registration, $sale, $request->user());

        return back()->with('success', 'Pago del consumo anulado: vuelve a quedar por cobrar.');
    }

    /** Rebaja en la inscripción (monto y motivo). 0 = sin rebaja. Queda en la auditoría. */
    public function discountRegistration(Request $request, TournamentRegistration $registration)
    {
        $data = $request->validate([
            'discount' => ['required', 'integer', 'min:0', 'max:'.(int) $registration->price],
            'discount_reason' => ['nullable', 'required_unless:discount,0', 'string', 'max:255'],
        ], ['discount.max' => 'La rebaja no puede superar el valor de la inscripción.', 'discount_reason.required_unless' => 'Indica el motivo de la rebaja.']);
        $before = (int) $registration->discount;
        $registration->update(['discount' => $data['discount'], 'discount_reason' => $data['discount'] ? $data['discount_reason'] : null]);
        $registration->recalculatePaid();
        AuditLog::record('registration.discount', $registration, $registration->name().': rebaja de '.Money::clp($before).' a '.Money::clp((int) $data['discount'])
            .($data['discount'] ? " ({$data['discount_reason']})" : ''));

        return back()->with('success', $data['discount'] ? 'Rebaja aplicada: ahora debe '.Money::clp($registration->balance()).'.' : 'Rebaja quitada.');
    }

    /** Reembolsa un pago de la inscripción (sirve también en clubes «Solo torneos», sin caja). */
    public function refundRegistration(Request $request, TournamentRegistration $registration, Payment $payment, PaymentService $payments)
    {
        abort_unless($payment->payable_type === $registration->getMorphClass() && (int) $payment->payable_id === $registration->id, 404);
        if ($payment->status->value !== 'paid') {
            throw new BusinessRuleException('Este pago ya no está vigente.');
        }
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $payments->refund($payment, $data['reason'], $request->user());

        return back()->with('success', 'Pago reembolsado.');
    }

    /** Asigna pareja a quien se inscribió buscando pareja. */
    public function setPartner(Request $request, TournamentRegistration $registration, RegistrationService $service)
    {
        $data = $request->validate(['player2_id' => ['required', 'integer', 'exists:users,id']]);
        $partner = $this->selectablePlayer($registration->category, (int) $data['player2_id']);
        $reg = $service->setPartner($registration, $partner);
        $club = $registration->category->club;
        if (! $partner->membershipIn($club)) {
            app(ClubSetupService::class)->addMember($club, $partner, [Role::Player->value]);
        }
        foreach (array_filter([$reg->player1, $reg->player2]) as $p) {
            if ($p->email) {
                rescue(fn () => $p->notify(new RegistrationNotification($reg)), report: true);
            }
        }

        return back()->with('success', 'Pareja asignada: '.$reg->fullName().'.');
    }

    /** Restricciones horarias de una inscripción: el personal las cambia en cualquier momento. */
    public function updateAvailability(Request $request, TournamentRegistration $registration, AvailabilityService $availability)
    {
        $data = $request->validate([
            'unavailability' => ['nullable', 'array', 'max:'.AvailabilityService::MAX_ITEMS],
            'unavailability.*.date' => ['required', 'date'],
            'unavailability.*.from' => ['nullable', 'date_format:H:i'],
            'unavailability.*.to' => ['nullable', 'date_format:H:i'],
        ]);
        $availability->updateByStaff($registration, $data['unavailability'] ?? []);

        return back()->with('success', 'Restricciones horarias guardadas.');
    }

    public function updateRegistration(Request $request, TournamentRegistration $registration)
    {
        $data = $request->validate(['seed' => ['nullable', 'integer', 'min:1'], 'team_name' => ['nullable', 'string', 'max:80'], 'notes' => ['nullable', 'string', 'max:255']]);
        $registration->update($data);

        return back()->with('success', 'Inscripción actualizada.');
    }

    public function result(Request $request, TournamentMatch $match, MatchResultService $results)
    {
        $data = $request->validate([
            'sets' => ['array'],
            'sets.*' => ['array', 'size:2'],
            'sets.*.*' => ['nullable', 'integer', 'min:0', 'max:99'],
            'status' => ['required', Rule::in(['finished', 'retired', 'walkover'])],
            'winner' => ['nullable', 'integer', Rule::in([1, 2])],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $results->record($match, $data['sets'] ?? [], $data['status'], $data['winner'] ?? null, $data['notes'] ?? null);
        // En la llave: si ya se sabe el rival del próximo partido, se avisa a las dos parejas.
        $next = TournamentMatch::withoutGlobalScopes()->whereIn('id', array_filter([$match->next_match_id, $match->loser_next_match_id]))->get()
            ->filter(fn (TournamentMatch $m) => ! $m->isDone() && $m->playerIds(1) && $m->playerIds(2));
        $this->notifyMatches($next, TournamentMatchesNotification::NEXT);

        return back()->with('success', 'Resultado guardado.'.$this->refreshRanking($match));
    }

    public function live(Request $request, TournamentMatch $match, MatchResultService $results)
    {
        $data = $request->validate(['sets' => ['required', 'array'], 'sets.*' => ['array', 'size:2']]);
        $results->live($match, $data['sets']);

        return back();
    }

    public function clearResult(TournamentMatch $match, MatchResultService $results)
    {
        $results->clear($match);

        return back()->with('success', 'Resultado borrado.'.$this->refreshRanking($match));
    }

    public function assign(Request $request, TournamentMatch $match, SchedulingService $scheduler)
    {
        $data = $request->validate(['court_id' => ['nullable', 'integer'], 'scheduled_at' => ['nullable', 'date'], 'minutes' => ['nullable', 'integer', 'min:15'],
            'force' => ['boolean']]);
        if (empty($data['court_id']) || empty($data['scheduled_at'])) {
            $scheduler->unschedule($match);

            return back()->with('success', 'Horario quitado.');
        }
        // force: «Lo acordé con la pareja» (programa aunque choque con su restricción horaria; queda en la auditoría).
        $before = $match->scheduled_at?->format('Y-m-d H:i').'|'.$match->court_id;
        $wasScheduled = (bool) $match->scheduled_at;
        $scheduler->assign($match, $data['court_id'], $data['scheduled_at'], $data['minutes'] ?? null, (bool) ($data['force'] ?? false));
        $match->refresh();
        if ($match->scheduled_at?->format('Y-m-d H:i').'|'.$match->court_id !== $before) {
            $this->notifyMatches([$match], $wasScheduled ? TournamentMatchesNotification::CHANGE : TournamentMatchesNotification::SCHEDULE);
        }

        return back()->with('success', 'Partido programado.');
    }

    /** Elimina el torneo con todo lo suyo (pide confirmación en la interfaz). */
    public function destroy(Request $request, Tournament $tournament, TournamentAdminService $admin)
    {
        $name = $tournament->name;
        $admin->delete($tournament, $request->user());

        return redirect()->route('admin.tournaments.index')->with('success', "Torneo «{$name}» eliminado.");
    }

    /** Muestra u oculta el torneo en el sitio del club (los puntos de ranking no cambian). */
    public function visibility(Request $request, Tournament $tournament)
    {
        $tournament->update(['is_public' => $request->boolean('is_public')]);

        return back()->with('success', $tournament->is_public
            ? 'El torneo vuelve a mostrarse en el sitio del club.'
            : 'El torneo quedó oculto del sitio del club. Los puntos de ranking de los jugadores se mantienen.');
    }

    /** Copia en borrador con los mismos datos y categorías. */
    public function duplicate(Request $request, Tournament $tournament, TournamentAdminService $admin)
    {
        $copy = $admin->duplicate($tournament, $request->user());

        return redirect()->route('admin.tournaments.show', $copy)->with('success', 'Copia creada como borrador: ajusta nombre y fechas, y abre las inscripciones cuando esté lista.');
    }

    /** Avisa por correo a los jugadores de estos partidos (cambio de horario, próximo rival…). */
    protected function notifyMatches(iterable $matches, string $kind): void
    {
        $list = collect($matches);
        if ($list->isEmpty()) {
            return;
        }
        $tournament = Tournament::withoutGlobalScopes()->find($list->first()->category->tournament_id);
        app(TournamentNotifier::class)->notify($tournament, $list, $kind);
    }

    /** Si el torneo ya está finalizado, recalcula sus puntos de ranking tras corregir un resultado. */
    protected function refreshRanking(TournamentMatch $match): string
    {
        $tournament = $match->category->tournament;
        if ($tournament->status !== TournamentStatus::Finished || ! $tournament->awards_ranking) {
            return '';
        }
        app(RankingService::class)->award($tournament);

        return ' Se recalcularon los puntos de ranking.';
    }

    /** Canchas para programar y asignar: las del club (activas) y las temporales de otros clubes de este torneo. */
    protected function tournamentCourts(Tournament $tournament): array
    {
        return app(SchedulingService::class)->courtsFor($tournament)
            ->map(fn (Court $c) => ['id' => $c->id, 'name' => $c->label(), 'venue' => $c->venue])->values()->all();
    }

    /** Jugador inscribible por el personal: miembro de este club o del club que organiza sus campeonatos. */
    protected function selectablePlayer(TournamentCategory $category, int $userId): User
    {
        $club = $category->club;
        $clubIds = array_filter([$club->id, $club->organizer_club_id]);
        $user = User::whereKey($userId)->whereHas('memberships', fn ($m) => $m->withoutGlobalScopes()->whereIn('club_id', $clubIds))->first();
        if (! $user) {
            throw new BusinessRuleException('Ese jugador no pertenece al club. Agrégalo primero como jugador.');
        }

        return $user;
    }

    protected function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'type' => ['required', Rule::enum(TournamentType::class)],
            'description' => ['nullable', 'string', 'max:5000'],
            'starts_on' => ['required', 'date'],
            'ends_on' => ['nullable', 'date', 'after_or_equal:starts_on'],
            'registration_closes_at' => ['nullable', 'date'],
            'is_public' => ['boolean'],
            'awards_ranking' => ['boolean'],
            'ranking_multiplier' => ['nullable', 'integer', 'min:10', 'max:500'],
            'is_home' => ['nullable', 'boolean'],
            'matches_per_pair' => ['nullable', 'integer', 'min:1', 'max:10'],
            'allow_unavailability' => ['boolean'],
            'require_accounts' => ['boolean'],
            'unavailability_mode' => ['sometimes', Rule::in(['simple', 'flexible'])],
            'unavailability_until' => ['nullable', 'date', 'after_or_equal:starts_on'],
            'prizes' => ['nullable', 'string', 'max:2000'],
            'rules' => ['nullable', 'string', 'max:5000'],
            'venue' => ['nullable', 'string', 'max:255'],
            'payment_info' => ['nullable', 'string', 'max:1000'],
            'cover' => ['nullable', 'image', 'max:4096'],
            'remove_cover' => ['boolean'],
        ], ['cover.max' => 'El flyer no puede pesar más de 4 MB.', 'cover.image' => 'El flyer debe ser una imagen.',
            'unavailability_until.after_or_equal' => 'El bloqueo de restricciones debe ser desde el inicio del torneo en adelante.']);
        // Flyer del torneo: se guarda al validar; «remove_cover» lo quita.
        unset($data['cover'], $data['remove_cover']);
        if (array_key_exists('matches_per_pair', $data)) {
            $data['matches_per_pair'] = $data['matches_per_pair'] ?? 2;
        }
        if (array_key_exists('ranking_multiplier', $data)) {
            $data['ranking_multiplier'] = $data['ranking_multiplier'] ?? 100;
        }
        if ($request->hasFile('cover')) {
            $data['cover_path'] = $request->file('cover')->store('tournaments/'.app(CurrentClub::class)->id(), 'public');
        } elseif ($request->boolean('remove_cover')) {
            $data['cover_path'] = null;
        }

        return $data;
    }

    protected function validatedCategory(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'level' => ['nullable', 'string', 'max:20'],
            'gender' => ['required', Rule::enum(CategoryGender::class)],
            // Mixtos: categorías de hombres y de mujeres que pueden jugar (vacío = todas).
            'mixed_levels' => ['nullable', 'array'],
            'mixed_levels.men' => ['nullable', 'array'],
            'mixed_levels.women' => ['nullable', 'array'],
            'mixed_levels.*.*' => ['string', Rule::in(PlayerCategory::options())],
            'format' => ['required', Rule::enum(CategoryFormat::class)],
            // Vacío = sin cupo: se inscriben todas y el sorteo arma los grupos con las que haya.
            'capacity' => ['nullable', 'integer', 'min:2', 'max:256'],
            'price' => ['nullable', 'integer', 'min:0'],
            'group_size' => ['nullable', 'integer', 'min:3', 'max:6'],
            'qualifiers_per_group' => ['nullable', 'integer', 'min:1', 'max:4'],
            'has_consolation' => ['boolean'],
            'rounds' => ['nullable', 'integer', 'min:1', 'max:20'],
            'match_format' => ['nullable', 'array'],
            'match_format.sets' => ['nullable', 'integer', Rule::in([1, 3])],
            'match_format.games_per_set' => ['nullable', 'integer', 'min:3', 'max:9'],
            'match_format.golden_point' => ['nullable', 'boolean'],
            'match_format.super_tiebreak' => ['nullable', 'boolean'],
            'match_format.tiebreak_points' => ['nullable', 'integer', 'min:5', 'max:21'],
            'match_format.americano_points' => ['nullable', 'integer', 'min:8', 'max:64'],
            'match_format.mode' => ['nullable', Rule::in(['points', 'time'])],
            'match_format.minutes' => ['nullable', 'integer', 'min:5', 'max:90'],
            'tiebreakers' => ['nullable', 'array'],
            'tiebreakers.*' => ['string', 'distinct', Rule::in(TournamentCategory::TIEBREAKER_RULES)],
        ]);
        if (array_key_exists('mixed_levels', $data) || $data['gender'] !== CategoryGender::Mixed->value) {
            $men = array_values($data['mixed_levels']['men'] ?? []);
            $women = array_values($data['mixed_levels']['women'] ?? []);
            $data['mixed_levels'] = $data['gender'] === CategoryGender::Mixed->value && ($men || $women) ? ['men' => $men, 'women' => $women] : null;
        }
        $data['price'] = (int) ($data['price'] ?? 0);
        $data['group_size'] = (int) ($data['group_size'] ?? TournamentCategory::DEFAULT_GROUP_SIZE);
        // Sin criterios elegidos se usa el orden por defecto del formato.
        $data['tiebreakers'] = array_values($data['tiebreakers'] ?? []) ?: null;
        $data['qualifiers_per_group'] = (int) ($data['qualifiers_per_group'] ?? 2);

        return $data;
    }
}
