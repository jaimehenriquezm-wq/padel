<?php

namespace App\Http\Controllers;

use App\Models\Club;
use Illuminate\Http\Request;
use Inertia\Inertia;

class HomeController extends Controller
{
    /** Portada de Padelea: lista de clubes activos. */
    public function index()
    {
        return Inertia::render('welcome', [
            'clubs' => Club::query()->where('status', '!=', 'suspended')->orderBy('name')->get()
                ->map(fn (Club $c) => ['name' => $c->name, 'slug' => $c->slug, 'city' => $c->city, 'logo' => $c->logoUrl(), 'color' => $c->primary_color,
                    'url' => route('club.home', ['club' => $c->slug])]),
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
