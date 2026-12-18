<?php

namespace Tests\Feature;

use App\Models\ClubMembership;
use App\Models\Reservation;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\User;
use App\Services\ReservationService;
use App\Services\Tournament\RegistrationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** «Eliminar jugador» desde la ficha: sus reservas quedan a su nombre como invitado. */
class MemberRemovalTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    protected function url(string $path): string
    {
        return "/c/{$this->club->slug}/admin{$path}";
    }

    public function test_player_added_by_mistake_is_deleted_and_reservation_keeps_the_name(): void
    {
        $p = $this->player('Cuto');
        $p->update(['phone' => '+56911112222']);
        $res = app(ReservationService::class)->create($this->club, [
            'court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00', 'minutes' => 90, 'user_id' => $p->id,
        ], $this->owner);

        $this->actingAs($this->owner)->delete($this->url("/jugadores/{$p->id}"))->assertSessionHas('success');

        $this->assertNull(User::find($p->id));
        $res = Reservation::withoutGlobalScopes()->find($res->id);
        $this->assertNull($res->user_id);
        $this->assertStringStartsWith('Cuto', $res->guest_name);
        $this->assertSame('+56911112222', $res->guest_phone);
    }

    public function test_player_with_own_account_only_leaves_the_club(): void
    {
        $p = $this->player('Ana');
        $p->forceFill(['last_login_at' => now()])->save();

        $this->actingAs($this->owner)->delete($this->url("/jugadores/{$p->id}"))->assertSessionHas('success');

        $this->assertNotNull(User::find($p->id));
        $this->assertFalse(ClubMembership::where('club_id', $this->club->id)->where('user_id', $p->id)->exists());
    }

    public function test_cannot_remove_staff_or_tournament_players(): void
    {
        $this->actingAs($this->owner)->delete($this->url("/jugadores/{$this->owner->id}"))->assertSessionHas('error');

        $a = $this->player('A');
        $t = Tournament::create(['club_id' => $this->club->id, 'name' => 'T', 'slug' => 't', 'starts_on' => '2026-12-19', 'ends_on' => '2026-12-20', 'status' => 'registration']);
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => '4ª', 'format' => 'round_robin', 'price' => 0]);
        app(RegistrationService::class)->register($cat, $a, $this->player('B'));

        $this->actingAs($this->owner)->delete($this->url("/jugadores/{$a->id}"))->assertSessionHas('error');
        $this->assertNotNull(User::find($a->id));
    }
}
