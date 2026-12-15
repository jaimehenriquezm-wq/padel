<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\CategoryFormat;
use App\Enums\CategoryGender;
use App\Enums\MatchStage;
use App\Enums\PaymentMethod;
use App\Enums\Role;
use App\Enums\TournamentStatus;
use App\Enums\TournamentType;
use App\Http\Controllers\Controller;
use App\Models\Court;
use App\Models\Draw;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentMatch;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Notifications\RegistrationNotification;
use App\Services\ClubSetupService;
use App\Services\PaymentService;
use App\Services\RankingService;
use App\Services\Tournament\DrawService;
use App\Services\Tournament\MatchResultService;
use App\Services\Tournament\RegistrationService;
use App\Services\Tournament\SchedulingService;
use App\Services\Tournament\StandingsService;
use App\Support\Present;
use Illuminate\Http\Request;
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

    public function store(Request $request)
    {
        $t = Tournament::create($this->validated($request) + ['organizer_id' => $request->user()->id, 'status' => TournamentStatus::Registration]);

        return redirect()->route('admin.tournaments.show', $t)->with('success', 'Torneo creado. Agrega sus categorías.');
    }

    public function show(Tournament $tournament, StandingsService $standings)
    {
        $tournament->load(['categories.registrations.player1', 'categories.registrations.player2', 'categories.groups.registrations']);
        $matches = TournamentMatch::with(['court', 'group', 'team1.player1', 'team1.player2', 'team2.player1', 'team2.player2', 't1p1', 't1p2', 't2p1', 't2p2'])
            ->whereIn('tournament_category_id', $tournament->categories->pluck('id'))
            ->orderBy('stage')->orderBy('round')->orderBy('position')->get();

        $categories = $tournament->categories->map(function (TournamentCategory $c) use ($matches, $standings) {
            $catMatches = $matches->where('tournament_category_id', $c->id);
            $groups = $c->groups->map(fn ($g) => ['id' => $g->id, 'name' => $g->name, 'standings' => $standings->forGroup($g)]);

            return Present::category($c) + [
                'registrations' => $c->registrations->sortBy(fn ($r) => [$r->status->value === 'withdrawn' ? 1 : 0, $r->seed ?? 999, $r->id])
                    ->values()->map(fn ($r) => Present::registration($r)),
                'groups' => $groups,
                'individual' => $c->isIndividual() && $catMatches->isNotEmpty() ? $standings->individual($c) : [],
                'matches' => $catMatches->values()->map(fn ($m) => Present::match($m)),
                'has_draw' => $catMatches->isNotEmpty(),
                'group_stage_done' => $c->format === CategoryFormat::GroupsKnockout && $standings->groupStageFinished($c),
                'has_knockout' => $catMatches->where('stage', MatchStage::Knockout)->isNotEmpty(),
                'spots_left' => $c->spotsLeft(),
                'draws' => Draw::with('performer')->where('tournament_category_id', $c->id)->latest()->get()
                    ->map(fn ($d) => ['id' => $d->id, 'type' => $d->type, 'performer' => $d->performer?->name, 'at' => $d->created_at->format('d/m/Y H:i')]),
            ];
        });

        return Inertia::render('admin/tournaments/show', [
            'tournament' => Present::tournament($tournament),
            'categories' => $categories,
            'courts' => Court::active()->ordered()->get(['id', 'name']),
            'formats' => CategoryFormat::options(),
            'genders' => CategoryGender::options(),
            'types' => TournamentType::options(),
            'statuses' => TournamentStatus::options(),
            'methods' => collect(PaymentMethod::cases())->reject(fn ($m) => $m === PaymentMethod::Flow)->map(fn ($m) => ['value' => $m->value, 'label' => $m->getLabel()])->values(),
            'public_url' => route('club.tournaments.show', $tournament),
            'tv_url' => route('club.tournaments.tv', $tournament),
        ]);
    }

    public function update(Request $request, Tournament $tournament)
    {
        $data = $this->validated($request) + $request->validate(['status' => ['required', Rule::enum(TournamentStatus::class)]]);
        $tournament->update($data);

        return back()->with('success', 'Torneo actualizado.');
    }

    public function close(Tournament $tournament, RankingService $ranking)
    {
        $pending = $tournament->matches()->whereNotIn('tournament_matches.status', ['finished', 'walkover', 'retired', 'bye'])->count();
        if ($pending) {
            return back()->with('error', "Faltan {$pending} partidos por jugar.");
        }
        $n = $ranking->closeTournament($tournament);

        return back()->with('success', "Torneo finalizado. Se asignaron puntos de ranking a {$n} jugadores.");
    }

    public function schedule(Request $request, Tournament $tournament, SchedulingService $scheduler)
    {
        $data = $request->validate([
            'court_ids' => ['required', 'array', 'min:1'],
            'date' => ['required', 'date'],
            'from' => ['required', 'date_format:H:i'],
            'to' => ['required', 'date_format:H:i'],
            'slot_minutes' => ['required', 'integer', 'min:15', 'max:180'],
            'rest_minutes' => ['nullable', 'integer', 'min:0', 'max:180'],
            'category_ids' => ['nullable', 'array'],
        ]);
        $r = $scheduler->schedule($tournament, $data['court_ids'], $data['date'], $data['from'], $data['to'], $data['slot_minutes'], (int) ($data['rest_minutes'] ?? 0), $data['category_ids'] ?? null);

        return back()->with('success', "Se programaron {$r['scheduled']} partidos.".($r['unscheduled'] ? " Quedaron {$r['unscheduled']} sin horario: amplía el rango o agrega canchas." : ''));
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
        $category->update($data);

        return back()->with('success', 'Categoría actualizada.');
    }

    public function destroyCategory(TournamentCategory $category)
    {
        if ($category->registrations()->exists()) {
            return back()->with('error', 'La categoría tiene inscritos; retíralos antes de eliminarla.');
        }
        $category->delete();

        return back()->with('success', 'Categoría eliminada.');
    }

    public function register(Request $request, TournamentCategory $category, RegistrationService $service, PaymentService $payments)
    {
        $data = $request->validate([
            'player1_id' => ['required', 'integer', 'exists:users,id'],
            'player2_id' => ['nullable', 'integer', 'exists:users,id', 'different:player1_id'],
            'looking_for_partner' => ['boolean'],
            'pay_amount' => ['nullable', 'integer', 'min:0'],
            'pay_method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);
        $reg = $service->register($category, User::findOrFail($data['player1_id']), isset($data['player2_id']) ? User::find($data['player2_id']) : null,
            (bool) ($data['looking_for_partner'] ?? false), $request->user(), staff: true, notes: $data['notes'] ?? null);
        if (! empty($data['pay_amount']) && ! empty($data['pay_method'])) {
            $payments->register($reg, (int) $data['pay_amount'], $data['pay_method'], $request->user());
        }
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

        return back()->with('success', 'Se armaron '.count($pairs).' parejas.');
    }

    public function draw(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->generate($category, $request->user(), $request->integer('courts') ?: null);

        return back()->with('success', 'Sorteo realizado y cuadro publicado.');
    }

    public function resetDraw(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->reset($category, $request->user());

        return back()->with('success', 'Cuadro borrado. Puedes volver a sortear.');
    }

    public function knockout(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->generateKnockoutFromGroups($category, $request->user());

        return back()->with('success', 'Llave final generada con los clasificados.');
    }

    public function nextRound(Request $request, TournamentCategory $category, DrawService $draws)
    {
        $draws->nextMexicanoRound($category, $request->user(), $request->integer('courts') ?: null);

        return back()->with('success', 'Siguiente ronda generada según la tabla.');
    }

    public function withdraw(Request $request, TournamentRegistration $registration, RegistrationService $service)
    {
        $service->withdraw($registration, $request->input('reason'));

        return back()->with('success', 'Inscripción retirada.');
    }

    public function payRegistration(Request $request, TournamentRegistration $registration, PaymentService $payments)
    {
        $data = $request->validate(['amount' => ['required', 'integer', 'min:1'], 'method' => ['required', Rule::enum(PaymentMethod::class)]]);
        $payments->register($registration, $data['amount'], $data['method'], $request->user());

        return back()->with('success', 'Pago de inscripción registrado.');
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

        return back()->with('success', 'Resultado guardado.');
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

        return back()->with('success', 'Resultado borrado.');
    }

    public function assign(Request $request, TournamentMatch $match, SchedulingService $scheduler)
    {
        $data = $request->validate(['court_id' => ['nullable', 'integer'], 'scheduled_at' => ['nullable', 'date'], 'minutes' => ['nullable', 'integer', 'min:15']]);
        if (empty($data['court_id']) || empty($data['scheduled_at'])) {
            $scheduler->unschedule($match);

            return back()->with('success', 'Horario quitado.');
        }
        $scheduler->assign($match, $data['court_id'], $data['scheduled_at'], $data['minutes'] ?? null);

        return back()->with('success', 'Partido programado.');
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
            'prizes' => ['nullable', 'string', 'max:2000'],
            'rules' => ['nullable', 'string', 'max:5000'],
        ]);

        return $data;
    }

    protected function validatedCategory(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'level' => ['nullable', 'string', 'max:20'],
            'gender' => ['required', Rule::enum(CategoryGender::class)],
            'format' => ['required', Rule::enum(CategoryFormat::class)],
            'capacity' => ['required', 'integer', 'min:2', 'max:128'],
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
            'match_format.americano_points' => ['nullable', 'integer', 'min:8', 'max:64'],
        ]);
        $data['price'] = (int) ($data['price'] ?? 0);
        $data['group_size'] = (int) ($data['group_size'] ?? 4);
        $data['qualifiers_per_group'] = (int) ($data['qualifiers_per_group'] ?? 2);

        return $data;
    }
}
