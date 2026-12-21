<?php

namespace Tests\Concerns;

use App\Enums\Role;
use App\Models\Club;
use App\Models\Court;
use App\Models\Rate;
use App\Models\User;
use App\Services\ClubSetupService;

trait BuildsClub
{
    protected Club $club;

    protected User $owner;

    /** @var array<Court> */
    protected array $courts = [];

    protected function buildClub(int $courts = 3): Club
    {
        $this->club = app(ClubSetupService::class)->create(
            ['name' => 'Club Prueba', 'city' => 'Santiago'],
            ['name' => 'Dueña Prueba', 'email' => 'duena@example.com', 'password' => 'secret123'],
        );
        $this->owner = User::where('email', 'duena@example.com')->first();
        for ($i = 1; $i <= $courts; $i++) {
            $this->courts[] = Court::create([
                'club_id' => $this->club->id, 'name' => "Cancha $i", 'sort' => $i,
                'indoor' => $i <= 2, 'durations' => [60, 90, 120],
            ]);
        }
        Rate::create(['club_id' => $this->club->id, 'name' => 'Valle', 'weekdays' => [1, 2, 3, 4, 5, 6, 7],
            'starts_at' => '08:00', 'ends_at' => '18:00', 'duration_minutes' => 90, 'price' => 18000, 'member_price' => 15000]);
        Rate::create(['club_id' => $this->club->id, 'name' => 'Punta', 'weekdays' => [1, 2, 3, 4, 5, 6, 7],
            'starts_at' => '18:00', 'ends_at' => '23:00', 'duration_minutes' => 90, 'price' => 24000]);

        return $this->club;
    }

    protected function player(string $name = 'Jugador', ?string $gender = null): User
    {
        $u = User::create(['name' => $name.' '.uniqid(), 'email' => uniqid().'@example.com', 'gender' => $gender, 'phone' => '+56 9 1234 5678']);
        app(ClubSetupService::class)->addMember($this->club, $u, [Role::Player->value]);

        return $u;
    }
}
