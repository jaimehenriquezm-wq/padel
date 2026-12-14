<?php

namespace App\Http\Middleware;

use App\Support\CurrentClub;
use Illuminate\Http\Request;
use Inertia\Middleware;
use Tighten\Ziggy\Ziggy;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    public function share(Request $request): array
    {
        $user = $request->user();
        $club = app(CurrentClub::class)->get();
        $membership = $user && $club ? $user->membershipIn($club) : null;

        return [
            ...parent::share($request),
            'name' => 'Padelea',
            'auth' => [
                'user' => $user ? [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'phone' => $user->phone,
                    'is_superadmin' => $user->is_superadmin,
                    'email_verified' => $user->hasVerifiedEmail(),
                ] : null,
                'roles' => $user && $club ? ($user->is_superadmin ? ['superadmin', 'dueno', 'admin', 'recepcion', 'organizador'] : ($membership?->roles ?? [])) : [],
                'staff_clubs' => fn () => $user ? $user->staffClubs()->map(fn ($c) => ['name' => $c->name, 'slug' => $c->slug])->values() : [],
            ],
            'club' => $club ? [
                'id' => $club->id,
                'name' => $club->name,
                'slug' => $club->slug,
                'logo' => $club->logoUrl(),
                'cover' => $club->coverUrl(),
                'color' => $club->primary_color,
                'description' => $club->description,
                'phone' => $club->phone,
                'whatsapp' => $club->whatsapp,
                'whatsapp_url' => $club->whatsappUrl('Hola, quiero reservar una cancha'),
                'email' => $club->email,
                'website' => $club->website,
                'instagram' => $club->instagram,
                'instagram_url' => $club->instagramUrl(),
                'facebook' => $club->facebook,
                'address' => $club->address,
                'city' => $club->city,
                'commune' => $club->commune,
                'maps_url' => $club->maps_url,
                'online_booking' => $club->online_booking_enabled,
            ] : null,
            'ziggy' => fn () => [...(new Ziggy)->toArray(), 'location' => $request->url()],
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
                'error' => fn () => $request->session()->get('error'),
            ],
        ];
    }
}
