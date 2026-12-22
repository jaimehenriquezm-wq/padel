<?php

namespace Tests\Feature;

use App\Enums\CategoryFormat;
use App\Models\Sale;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Services\DebtService;
use App\Services\MatchPlayersService;
use App\Services\PaymentService;
use App\Services\ReservationService;
use App\Services\Tournament\RegistrationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class DebtsTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    public function test_lists_everything_owed_person_by_person(): void
    {
        // Reserva de $24.000 (4 cupos de $6.000): pagan el titular y uno; deben el invitado y el cupo vacío (al titular).
        $holder = $this->player('Titular');
        $mate = $this->player('Compa');
        $r = app(ReservationService::class)->create($this->club, [
            'court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00', 'minutes' => 90,
            'user_id' => $holder->id, 'participants' => [['user_id' => $mate->id], ['name' => 'Primo de Juan']],
        ], $this->owner)->fresh(['participants']);
        app(MatchPlayersService::class)->pay($r, 1, 6000, 'cash', $this->owner);
        app(MatchPlayersService::class)->pay($r->fresh(['participants']), 2, 6000, 'cash', $this->owner);

        // Inscripción de $30.000: A pagó su mitad, B debe $15.000.
        $t = Tournament::create(['club_id' => $this->club->id, 'name' => 'Interclub', 'type' => 'interclub', 'starts_on' => '2026-12-20', 'status' => 'registration']);
        $cat = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => '4ª', 'format' => CategoryFormat::RoundRobin, 'price' => 30000]);
        $a = $this->player('A');
        $b = $this->player('B');
        $reg = app(RegistrationService::class)->register($cat, $a, $b);
        app(PaymentService::class)->registerForRegistration($reg, 15000, 'cash', $this->owner, $a->id);

        // Consumo de un invitado sin cuenta.
        Sale::create(['club_id' => $this->club->id, 'concept' => 'Agua', 'quantity' => 2, 'unit_price' => 1000, 'total' => 2000, 'customer_name' => 'Don Pedro', 'sold_at' => now()]);

        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00'));
        $people = collect(app(DebtService::class)->people($this->club))->keyBy('name');

        $this->assertSame(6000, $people['Primo de Juan']['total']);
        $this->assertSame(6000, $people[$holder->name]['total']); // su cupo pagado + el vacío
        $this->assertArrayNotHasKey($mate->name, $people->all());
        $this->assertSame(15000, $people[$b->name]['total']);
        $this->assertArrayNotHasKey($a->name, $people->all());
        $this->assertSame(2000, $people['Don Pedro']['total']);
        // Lo de torneos va en su propia pestaña.
        $this->assertSame(['tournament'], array_column($people[$b->name]['items'], 'area'));
        $this->assertSame(['club'], array_column($people['Don Pedro']['items'], 'area'));

        $this->actingAs($this->owner)->get('/c/'.$this->club->slug.'/admin/deudores')->assertOk()
            ->assertInertia(fn ($p) => $p->component('admin/debts/index')->where('total', 29000));
    }
}
