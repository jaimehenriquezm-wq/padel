<?php

namespace App\Http\Controllers\Club\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\RankingPointRule;
use App\Services\Tournament\EligibilityService;
use App\Support\CurrentClub;
use App\Support\PlayerCategory;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

/** Ficha pública del club, políticas de reserva y tabla de puntos del ranking. */
class ClubSettingsController extends Controller
{
    public function __construct(protected CurrentClub $current) {}

    public function edit()
    {
        $club = $this->current->get();

        return Inertia::render('admin/club/edit', [
            'form' => $club->only(['name', 'description', 'primary_color', 'phone', 'whatsapp', 'email', 'website', 'instagram', 'facebook', 'tiktok',
                'address', 'commune', 'city', 'region', 'maps_url', 'regulations', 'online_booking_enabled']),
            'logo' => $club->logoUrl(),
            'cover' => $club->coverUrl(),
            'settings' => array_merge(Club::DEFAULT_SETTINGS, $club->settings ?? []),
            'ranking_rules' => RankingPointRule::orderBy('tournament_type')->get()->groupBy('tournament_type')
                ->map(fn ($g) => $g->mapWithKeys(fn ($r) => [$r->stage_reached->value => $r->points])),
            'public_url' => route('club.home'),
        ]);
    }

    public function update(Request $request)
    {
        $club = $this->current->get();
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:2000'],
            'primary_color' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'phone' => ['nullable', 'string', 'max:30'],
            'whatsapp' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email'],
            'website' => ['nullable', 'string', 'max:255'],
            'instagram' => ['nullable', 'string', 'max:255'],
            'facebook' => ['nullable', 'string', 'max:255'],
            'tiktok' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:255'],
            'commune' => ['nullable', 'string', 'max:120'],
            'city' => ['nullable', 'string', 'max:120'],
            'region' => ['nullable', 'string', 'max:120'],
            'maps_url' => ['nullable', 'string', 'max:500'],
            'regulations' => ['nullable', 'string', 'max:10000'],
            'online_booking_enabled' => ['boolean'],
            'settings' => ['array'],
            ...collect(Club::DEFAULT_SETTINGS)->filter(fn ($v) => is_int($v))
                ->mapWithKeys(fn ($v, $k) => ["settings.$k" => ['nullable', 'integer', 'min:0', 'max:1000']])->all(),
            'settings.day_cutoff_hour' => ['nullable', 'integer', 'min:0', 'max:12'],
            'settings.titles_to_promote' => ['nullable', 'integer', 'min:0', 'max:20'],
            'settings.category_eligibility' => ['nullable', Rule::in(EligibilityService::MODES)],
            'settings.women_top_equals' => ['nullable', 'integer', 'min:0', 'max:20'],
            'settings.reservation_email_price' => ['nullable', 'boolean'],
            'settings.require_phone' => ['nullable', 'boolean'],
            'settings.ask_player_category' => ['nullable', 'boolean'],
            'settings.ranking_size_scale' => ['nullable'],
            'settings.ranking_description' => ['nullable', 'string', 'max:3000'],
            'settings.category_scales' => ['nullable'],
            'ranking_rules' => ['array'],
            'logo' => ['nullable', 'image', 'max:2048'],
            'cover' => ['nullable', 'image', 'max:4096'],
        ]);
        $settings = $this->settings($data['settings'] ?? []);
        $club->update(collect($data)->except(['settings', 'ranking_rules', 'logo', 'cover'])->all() + ['settings' => array_merge($club->settings ?? [], $settings)]);

        foreach ($data['ranking_rules'] ?? [] as $type => $stages) {
            foreach ((array) $stages as $stage => $points) {
                RankingPointRule::updateOrCreate(['club_id' => $club->id, 'tournament_type' => $type, 'stage_reached' => $stage], ['points' => (int) $points]);
            }
        }
        if ($request->hasFile('logo')) {
            $club->update(['logo_path' => $request->file('logo')->store("clubs/{$club->id}", 'public')]);
        }
        if ($request->hasFile('cover')) {
            $club->update(['cover_path' => $request->file('cover')->store("clubs/{$club->id}", 'public')]);
        }
        AuditLog::record('club.updated', $club, 'Ficha y políticas del club actualizadas');

        return back()->with('success', 'Datos del club guardados.');
    }

    /**
     * Ajustes del club: los numéricos como enteros; los de torneos con su propio formato.
     * La escala de ranking llega como JSON (así una lista vacía también se puede guardar).
     */
    protected function settings(array $input): array
    {
        $out = [];
        foreach (Club::DEFAULT_SETTINGS as $key => $default) {
            // Un texto vaciado llega como null: se guarda vacío (así se puede borrar).
            if (is_string($default) && array_key_exists($key, $input) && $input[$key] === null) {
                $input[$key] = '';
            }
            if (! array_key_exists($key, $input) || $input[$key] === null) {
                continue;
            }
            $value = $input[$key];
            $out[$key] = match (true) {
                $key === 'ranking_size_scale' => $this->scale($value),
                $key === 'category_scales' => $this->categoryScales($value),
                is_bool($default) => filter_var($value, FILTER_VALIDATE_BOOLEAN),
                is_int($default) => (int) $value,
                default => (string) $value,
            };
        }

        return $out;
    }

    /** @return array<int, array{min_teams: int, percent: int}> */
    protected function scale(mixed $value): array
    {
        $rows = is_string($value) ? json_decode($value, true) : $value;
        $v = Validator::make(['rows' => is_array($rows) ? array_values($rows) : null], [
            'rows' => ['present', 'array', 'max:10'],
            'rows.*.min_teams' => ['required', 'integer', 'min:1', 'max:256'],
            'rows.*.percent' => ['required', 'integer', 'min:0', 'max:200'],
        ], [], ['rows.*.min_teams' => 'parejas mínimas', 'rows.*.percent' => 'porcentaje']);
        if ($v->fails() || ! is_array($rows)) {
            throw ValidationException::withMessages(['settings.ranking_size_scale' => $v->errors()->first() ?: 'La escala de puntos no es válida.']);
        }
        $rows = $v->validated()['rows'];

        return collect($rows)->map(fn ($r) => ['min_teams' => (int) $r['min_teams'], 'percent' => (int) $r['percent']])
            ->unique('min_teams')->sortBy('min_teams')->values()->all();
    }

    /**
     * Escalas de categorías: [{name, gender, levels: [...]}], de la mejor a la más baja.
     *
     * @return list<array{name: string, gender: string, levels: list<string>}>
     */
    protected function categoryScales(mixed $value): array
    {
        $rows = is_string($value) ? json_decode($value, true) : $value;
        $v = Validator::make(['rows' => is_array($rows) ? array_values($rows) : null], [
            'rows' => ['present', 'array', 'max:6'],
            'rows.*.name' => ['required', 'string', 'max:40'],
            'rows.*.gender' => ['required', Rule::in(PlayerCategory::GENDERS)],
            'rows.*.levels' => ['required', 'array', 'min:1', 'max:20'],
            'rows.*.levels.*' => ['required', 'string', 'max:20'],
        ], [], ['rows.*.name' => 'nombre de la escala', 'rows.*.levels' => 'categorías', 'rows.*.levels.*' => 'categoría']);
        if ($v->fails() || ! is_array($rows)) {
            throw ValidationException::withMessages(['settings.category_scales' => $v->errors()->first() ?: 'Las categorías no son válidas.']);
        }
        $out = [];
        $seen = [];
        foreach ($v->validated()['rows'] as $r) {
            $levels = [];
            foreach ($r['levels'] as $l) {
                $l = trim($l);
                $k = mb_strtolower($l);
                if ($l === '' || isset($seen[$k])) {
                    if ($l !== '') {
                        throw ValidationException::withMessages(['settings.category_scales' => "La categoría «{$l}» está repetida: cada nombre debe ser único."]);
                    }

                    continue;
                }
                $seen[$k] = true;
                $levels[] = $l;
            }
            if ($levels) {
                $out[] = ['name' => trim($r['name']), 'gender' => $r['gender'], 'levels' => $levels];
            }
        }

        return $out;
    }

    public function audit(Request $request)
    {
        $logs = AuditLog::with('user')->latest('created_at')
            ->when($request->query('accion'), fn ($q, $a) => $q->where('action', 'like', $a.'%'))
            ->paginate(50)->withQueryString()->through(fn ($l) => [
                'id' => $l->id, 'action' => $l->action, 'description' => $l->description, 'user' => $l->user?->name,
                'changes' => $l->changes, 'created_at' => $l->created_at->format('d/m/Y H:i'),
            ]);

        return Inertia::render('admin/audit', ['logs' => $logs, 'filter' => $request->query('accion')]);
    }
}
