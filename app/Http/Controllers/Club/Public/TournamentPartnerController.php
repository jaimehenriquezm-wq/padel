<?php

namespace App\Http\Controllers\Club\Public;

use App\Http\Controllers\Controller;
use App\Models\ClubMembership;
use App\Models\Tournament;
use App\Models\User;
use App\Services\Tournament\EligibilityService;
use App\Support\CurrentClub;
use App\Support\PersonName;
use Illuminate\Http\Request;

/**
 * Búsqueda de pareja para la inscripción en línea: jugadores del club por nombre (o por correo exacto,
 * para no exponer correos). Si se indica la categoría, avisa si la pareja cumpliría la categoría.
 */
class TournamentPartnerController extends Controller
{
    public const LIMIT = 8;

    public function search(Request $request, Tournament $tournament, CurrentClub $current, EligibilityService $eligibility)
    {
        abort_unless($tournament->visibleTo($request->user()), 404);
        $q = trim((string) $request->query('q'));
        if (mb_strlen($q) < 2) {
            return response()->json([]);
        }
        $club = $current->get();
        $me = $request->user();
        $clubIds = array_values(array_filter([$club->id, $club->organizer_club_id]));
        $isEmail = str_contains($q, '@');

        $users = User::query()
            ->whereKeyNot($me->id)
            ->whereHas('memberships', fn ($m) => $m->withoutGlobalScopes()->whereIn('club_id', $clubIds)->where('active', true))
            ->when($isEmail,
                fn ($w) => $w->whereRaw('LOWER(email) = ?', [mb_strtolower($q)]),
                fn ($w) => $w->where('name', 'like', '%'.str_replace(['%', '_'], ['\%', '\_'], PersonName::format($q)).'%'))
            ->orderBy('name')->limit(self::LIMIT)->get();

        $category = $request->filled('category_id')
            ? $tournament->categories()->withoutGlobalScopes()->whereKey($request->integer('category_id'))->first()
            : null;
        $categories = ClubMembership::withoutGlobalScopes()->whereIn('club_id', $clubIds)->whereIn('user_id', $users->pluck('id'))
            ->get()->sortBy(fn ($m) => $m->club_id === $club->id ? 0 : 1)->groupBy('user_id');

        $blocker = fn (User $u) => match (true) {
            ! $tournament->require_accounts => null,
            ! $u->managesOwnAccount() => 'Todavía no activa su cuenta: debe entrar a la plataforma al menos una vez (con el correo de invitación o «¿Olvidaste tu contraseña?»).',
            $u->missingPhoneFor($club) => 'Le falta el teléfono en su perfil: debe agregarlo para que puedan inscribirse.',
            default => null,
        };

        return response()->json($users->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'photo' => $u->photoUrl(),
            'category' => $categories->get($u->id)?->pluck('category')->filter()->first(),
            // null = pueden jugar juntos esta categoría; texto = por qué no.
            'warning' => $blocker($u) ?? ($category && ! $category->isIndividual() ? $eligibility->check($category, $me, $u) : null),
        ])->values());
    }
}
