<?php

namespace App\Http\Controllers;

use App\Models\Club;
use Illuminate\Http\Request;
use Inertia\Inertia;

class HomeController extends Controller
{
    /** Portada de Padelea: el club fundador destacado y la lista de clubes activos (el fundador primero). */
    public function index()
    {
        $founding = config('padelea.founding_club');
        $card = fn (Club $c) => ['name' => $c->name, 'slug' => $c->slug, 'city' => $c->city, 'logo' => $c->logoUrl(), 'color' => $c->primary_color,
            'url' => route('club.home', ['club' => $c->slug]), 'founding' => $c->slug === $founding];
        $clubs = Club::query()->where('status', '!=', 'suspended')->orderBy('name')->get()
            ->sortBy(fn (Club $c) => $c->slug === $founding ? 0 : 1)->values();

        return Inertia::render('welcome', [
            'clubs' => $clubs->map($card),
            'founding' => ($c = $clubs->firstWhere('slug', $founding)) ? $card($c) : null,
        ]);
    }

    /** Después de entrar, cada usuario va a su lugar: plataforma, gestión de su club o su cuenta. */
    public function dashboard(Request $request)
    {
        $user = $request->user();
        if ($user->is_superadmin) {
            return redirect()->route('platform.clubs.index');
        }
        if ($club = $user->staffClubs()->first()) {
            return redirect()->route('admin.dashboard', ['club' => $club->slug]);
        }
        if ($club = $user->clubs()->first()) {
            return redirect()->route('club.account', ['club' => $club->slug]);
        }

        return redirect()->route('home');
    }
}
