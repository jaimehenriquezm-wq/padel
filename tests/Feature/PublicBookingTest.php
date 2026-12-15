<?php

namespace Tests\Feature;

use App\Enums\ClubEdition;
use App\Models\Rate;
use App\Services\ReservationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Sitio público del club: página de reservas y «Mi cuenta». */
class PublicBookingTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->buildClub();
        Notification::fake();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 07:00'));
    }

    private function base(): string
    {
        return '/c/'.$this->club->slug;
    }

    public function test_horario_sin_tarifa_no_se_ofrece(): void
    {
        Rate::withoutGlobalScopes()->where('club_id', $this->club->id)->where('name', 'Punta')->delete();

        $this->get($this->base().'/reservar?fecha=2026-12-15&duracion=90')->assertOk()->assertInertia(function ($p) {
            $times = collect($p->toArray()['props']['slots'][0]['times'])->keyBy('time');
            $this->assertTrue($times['10:00']['available']);
            $this->assertSame(18000, $times['10:00']['price']);
            // Desde las 18:00 no hay tarifa: no se puede reservar a $0.
            $this->assertFalse($times['19:00']['available']);
            $this->assertNull($times['19:00']['price']);
        });
    }

    public function test_fecha_invalida_vuelve_a_hoy(): void
    {
        $this->get($this->base().'/reservar?fecha=abc')->assertOk()
            ->assertInertia(fn ($p) => $p->where('date', '2026-12-14'));
        $this->get($this->base().'/reservar?fecha=2026-13-45')->assertOk()
            ->assertInertia(fn ($p) => $p->where('date', '2026-12-14'));
    }

    public function test_club_solo_torneos_redirige_a_la_portada(): void
    {
        $this->club->update(['edition' => ClubEdition::Tournaments]);

        $this->get($this->base().'/reservar')
            ->assertRedirect(route('club.home', ['club' => $this->club->slug]))
            ->assertSessionHas('error', 'Este club no ofrece reservas en línea.');
    }

    public function test_no_se_ofrece_cancelar_una_reserva_que_ya_empezo(): void
    {
        $player = $this->player();
        $service = app(ReservationService::class);
        $later = $service->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-14 10:00', 'minutes' => 90, 'user_id' => $player->id], $this->owner);
        $started = $service->create($this->club, ['court_id' => $this->courts[1]->id, 'starts_at' => '2026-12-14 08:00', 'minutes' => 90, 'user_id' => $player->id], $this->owner);

        $this->travelTo(CarbonImmutable::parse('2026-12-14 08:30'));
        $this->actingAs($player)->get($this->base().'/mi-cuenta')->assertOk()->assertInertia(function ($p) use ($later, $started) {
            $upcoming = collect($p->toArray()['props']['upcoming'])->keyBy('id');
            $this->assertTrue($upcoming[$later->id]['can_cancel']);
            $this->assertFalse($upcoming[$started->id]['can_cancel']);
        });
    }
}
