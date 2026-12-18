<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Club que recibe reservas solo por WhatsApp: el sitio no muestra horarios ni ocupación. */
class WhatsappBookingTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    public function test_booking_off_hides_availability_and_points_to_whatsapp(): void
    {
        $this->buildClub();
        $this->club->update(['online_booking_enabled' => false, 'whatsapp' => '+56 9 8786 1844']);

        $this->get("/c/{$this->club->slug}")->assertOk()->assertInertia(fn (Assert $p) => $p
            ->where('club.online_booking', false)
            ->where('club.booking_by_whatsapp', true)
            ->where('club.whatsapp_url', fn ($u) => str_starts_with($u, 'https://wa.me/56987861844')));

        $this->get("/c/{$this->club->slug}/reservar")->assertOk()->assertInertia(fn (Assert $p) => $p
            ->where('enabled', false)->where('slots', []));
    }

    public function test_booking_on_keeps_online_flow(): void
    {
        $this->buildClub();
        $this->club->update(['online_booking_enabled' => true, 'whatsapp' => '+56 9 8786 1844']);

        $this->get("/c/{$this->club->slug}")->assertInertia(fn (Assert $p) => $p
            ->where('club.online_booking', true)->where('club.booking_by_whatsapp', false));
    }
}
