<?php

namespace Tests\Feature;

use App\Models\Reservation;
use App\Models\User;
use App\Services\ReservationService;
use App\Support\PersonName;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

/** Los nombres de personas se guardan siempre en mayúsculas. */
class PersonNameTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
    }

    public function test_format(): void
    {
        $this->assertSame('JOSÉ MUÑOZ', PersonName::format('  josé   muñoz '));
        $this->assertSame('ana@example.com', PersonName::format('ana@example.com'));
        $this->assertNull(PersonName::format(null));
    }

    public function test_names_are_saved_in_uppercase_and_found_however_they_are_typed(): void
    {
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/jugadores", ['name' => 'ángela  núñez', 'email' => 'angela@example.com', 'roles' => ['jugador']]);
        $this->assertSame('ÁNGELA NÚÑEZ', User::where('email', 'angela@example.com')->value('name'));
        $this->getJson("/c/{$this->club->slug}/admin/jugadores/buscar?q=ángela")->assertOk()->assertJsonFragment(['name' => 'ÁNGELA NÚÑEZ']);

        $r = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00', 'minutes' => 90, 'guest_name' => 'rapaz'], $this->owner);
        $this->assertSame('RAPAZ', $r->fresh()->guest_name);
    }

    public function test_migration_fixes_the_names_already_registered(): void
    {
        $r = app(ReservationService::class)->create($this->club, ['court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00', 'minutes' => 90, 'guest_name' => 'x'], $this->owner);
        DB::table('users')->where('id', $this->owner->id)->update(['name' => 'Dueña  prueba']);
        DB::table('reservations')->where('id', $r->id)->update(['guest_name' => 'tío kanso', 'updated_at' => '2026-12-01 10:00:00']);

        (require database_path('migrations/2026_12_31_100000_uppercase_person_names.php'))->up();

        $this->assertSame('DUEÑA PRUEBA', $this->owner->fresh()->name);
        $fresh = Reservation::withoutGlobalScopes()->find($r->id);
        $this->assertSame('TÍO KANSO', $fresh->guest_name);
        $this->assertSame('2026-12-01 10:00:00', $fresh->updated_at->format('Y-m-d H:i:s'));
    }
}
