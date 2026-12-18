<?php

namespace App\Http\Middleware;

use App\Services\PartnerClubService;
use App\Services\ProfileService;
use App\Support\CurrentClub;
use App\Support\PlayerCategory;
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
                    'email_verified' => ! $user->mustConfirmEmail(),
                    'photo' => $user->photoUrl(),
                ] : null,
                'roles' => $user && $club ? ($user->is_superadmin ? ['superadmin', 'dueno', 'admin', 'recepcion', 'organizador'] : ($membership?->roles ?? [])) : [],
                'permissions' => $user && $club ? $user->permissionsIn($club) : [],
                'profile_label' => fn () => $user && $club ? ($user->is_superadmin ? 'Administración Padelea'
                    : implode(' · ', array_intersect_key(app(ProfileService::class)->roleOptions($club), array_flip($membership?->roles ?? [])))) : null,
                'staff_clubs' => fn () => $user ? $user->staffClubs()->map(fn ($c) => ['name' => $c->name, 'slug' => $c->slug])->values() : [],
            ],
            // Perezosa: las pantallas de acceso fijan el club en el controlador, después de este middleware.
            'club' => fn () => ($club = app(CurrentClub::class)->get()) ? [
                'id' => $club->id,
                'name' => $club->name,
                'slug' => $club->slug,
                'logo' => $club->logoUrl(),
                'cover' => $club->coverUrl(),
                'color' => $club->primary_color,
                'description' => $club->description,
                'phone' => $club->phone,
                'whatsapp' => $club->whatsapp,
                'whatsapp_url' => $club->whatsappUrl($club->edition->hasBookings() ? 'Hola, quiero reservar una cancha' : 'Hola, quiero información sobre los torneos'),
                'email' => $club->email,
                'website' => $club->website,
                'instagram' => $club->instagram,
                'instagram_url' => $club->instagramUrl(),
                'facebook' => $club->facebook,
                'address' => $club->address,
                'city' => $club->city,
                'commune' => $club->commune,
                'maps_url' => $club->maps_url,
                'online_booking' => $club->bookingOpen(),
                // Escalas de categorías del club (selectores agrupados: «Varones: 1ª…6ª», «Damas: Damas A…D»).
                'category_groups' => PlayerCategory::groups($club),
                // Club que arrienda canchas pero recibe las reservas por WhatsApp (no muestra su ocupación en línea).
                'booking_by_whatsapp' => $club->edition->hasBookings() && ! $club->online_booking_enabled && (bool) $club->whatsapp,
                'edition' => $club->edition->value,
                'organizer' => $club->organizer ? ['name' => $club->organizer->name, 'slug' => $club->organizer->slug] : null,
                'can_partner' => $request->user() && app(PartnerClubService::class)->canOrganize($club, $request->user()),
            ] : null,
            'ziggy' => fn () => [...(new Ziggy)->toArray(), 'location' => $request->url()],
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
                'error' => fn () => $request->session()->get('error'),
            ],
        ];
    }
}
