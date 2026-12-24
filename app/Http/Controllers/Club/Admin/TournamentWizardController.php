<?php

namespace App\Http\Controllers\Club\Admin;

use App\Enums\CategoryFormat;
use App\Enums\CategoryGender;
use App\Enums\TournamentType;
use App\Models\TournamentCategory;
use App\Services\InterclubService;
use App\Services\Tournament\FormatPreviewService;
use App\Services\Tournament\TournamentWizardService;
use App\Support\CurrentClub;
use App\Support\PlayerCategory;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

/**
 * Asistente por pasos para crear un torneo con sus categorías.
 * Reusa la validación de la ficha del torneo (TournamentController::validated / validatedCategory),
 * así un torneo creado aquí cumple exactamente las mismas reglas.
 */
class TournamentWizardController extends TournamentController
{
    /** Pasos: 1 tipo de evento · 2 datos · 3 categorías · 4 cómo se juega · 5 revisar y publicar. */
    public const STEPS = 5;

    public function create()
    {
        return Inertia::render('admin/tournaments/create', [
            'formats' => CategoryFormat::options(),
            'genders' => CategoryGender::options(),
            'types' => TournamentType::options(),
            'levels' => PlayerCategory::options(),
            'level_groups' => PlayerCategory::groups(),
            'defaults' => [
                'match_format' => TournamentCategory::DEFAULT_MATCH_FORMAT,
                'group_size' => TournamentCategory::DEFAULT_GROUP_SIZE,
                'qualifiers_per_group' => 2,
                'tiebreakers' => [
                    'team' => TournamentCategory::DEFAULT_TIEBREAKERS,
                    'points' => TournamentCategory::AMERICANO_TIEBREAKERS,
                ],
            ],
            'tiebreaker_labels' => ['team' => TournamentCategory::tiebreakerLabels(false), 'points' => TournamentCategory::tiebreakerLabels(true)],
        ]);
    }

    /**
     * Guarda el torneo. Con validate_only=1 sólo valida hasta el paso indicado (para avanzar en el asistente
     * con los mensajes del servidor) y vuelve sin crear nada.
     */
    public function storeWizard(Request $request, TournamentWizardService $wizard, CurrentClub $current)
    {
        $step = max(1, min(self::STEPS, $request->integer('step', self::STEPS)));
        $request->validate(['format' => ['required', Rule::enum(CategoryFormat::class)]], ['format.required' => 'Elige el tipo de evento.']);

        $tournament = [];
        if ($step >= 2) {
            $extra = $request->validate([
                'venue' => ['nullable', 'string', 'max:255'],
                'rival_teams' => ['nullable', 'string', 'max:600'],
                'payment_info' => ['nullable', 'string', 'max:1000'],
                'allow_unavailability' => ['boolean'],
                'cover' => ['nullable', 'image', 'max:4096'],
            ], ['cover.image' => 'El flyer debe ser una imagen (JPG o PNG).', 'cover.max' => 'El flyer no puede pesar más de 4 MB.']);
            // Sin archivos: el flyer lo guarda el servicio sólo al crear (no en cada paso validado).
            $tournament = collect($this->validated($request->duplicate(null, null, null, null, [])))->except(['cover', 'cover_path', 'status'])->all()
                + collect($extra)->except(['cover', 'rival_teams'])->all();
        }

        $categories = [];
        if ($step >= 3) {
            $request->validate(
                ['categories' => ['required', 'array', 'min:1', 'max:'.TournamentWizardService::MAX_CATEGORIES]],
                ['categories.required' => 'Agrega al menos una categoría.', 'categories.min' => 'Agrega al menos una categoría.'],
            );
            $categories = $this->validatedCategories($request->input('categories'));
        }

        if ($request->boolean('validate_only') && $step < self::STEPS) {
            return back();
        }
        if ($step < self::STEPS) {
            throw ValidationException::withMessages(['step' => 'Completa todos los pasos del asistente.']);
        }

        $t = $wizard->create($current->get(), $request->user(), $tournament, $categories, $request->boolean('publish'), $request->file('cover'));
        // Interclub: los equipos rivales escritos en el asistente (el del club se crea solo).
        if ($t->type === TournamentType::Interclub) {
            app(InterclubService::class)->addTeams($t, (string) $request->input('rival_teams'));
        }

        return redirect()->route('admin.tournaments.show', $t)->with('success', $request->boolean('publish')
            ? '¡Torneo creado con inscripciones abiertas! Comparte el enlace con los jugadores.'
            : 'Torneo guardado como borrador. Cuando esté listo, cámbialo a «Inscripciones abiertas».');
    }

    /** Vista previa en palabras del formato de una categoría (asistente y formulario de categoría de la ficha). */
    public function preview(Request $request, FormatPreviewService $preview)
    {
        $format = CategoryFormat::tryFrom((string) $request->query('format')) ?? CategoryFormat::GroupsKnockout;
        $mf = array_filter((array) $request->query('match_format', []), fn ($v) => $v !== null && $v !== '');
        foreach (['sets', 'games_per_set', 'tiebreak_points', 'americano_points', 'minutes'] as $k) {
            if (isset($mf[$k])) {
                $mf[$k] = max(1, min(99, (int) $mf[$k]));
            }
        }
        foreach (['golden_point', 'super_tiebreak'] as $k) {
            if (isset($mf[$k])) {
                $mf[$k] = filter_var($mf[$k], FILTER_VALIDATE_BOOLEAN);
            }
        }
        if (isset($mf['mode']) && ! in_array($mf['mode'], ['points', 'time'], true)) {
            unset($mf['mode']);
        }
        $category = new TournamentCategory([
            'format' => $format,
            'group_size' => max(3, min(6, $request->integer('group_size', TournamentCategory::DEFAULT_GROUP_SIZE))),
            'qualifiers_per_group' => max(1, min(4, $request->integer('qualifiers_per_group', 2))),
            'has_consolation' => $request->boolean('has_consolation'),
            'rounds' => $request->integer('rounds') ?: null,
            'capacity' => $request->filled('capacity') ? max(2, min(256, $request->integer('capacity'))) : null,
            'match_format' => $mf,
            'tiebreakers' => array_values(array_intersect((array) $request->query('tiebreakers', []), TournamentCategory::TIEBREAKER_RULES)) ?: null,
        ]);
        $teams = $request->filled('teams') ? max(0, min(128, $request->integer('teams'))) : null;

        return response()->json($preview->describe($category, $teams));
    }

    /**
     * Valida cada categoría con las reglas de la ficha; los errores quedan como «categories.N.campo».
     *
     * @return list<array<string, mixed>>
     */
    protected function validatedCategories(mixed $input): array
    {
        $out = [];
        $errors = [];
        foreach (array_values(is_array($input) ? $input : []) as $i => $cat) {
            try {
                $out[] = $this->validatedCategory(Request::create('/', 'POST', is_array($cat) ? $cat : []));
            } catch (ValidationException $e) {
                foreach ($e->errors() as $key => $messages) {
                    $errors["categories.{$i}.{$key}"] = $messages;
                }
            }
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $out;
    }
}
