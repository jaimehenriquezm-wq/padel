<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Models\StaffShift;
use App\Models\User;
use App\Services\ClubSetupService;
use App\Services\ShiftService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class ShiftTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected User $ana;

    protected User $beto;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00')); // lunes; el club abre 08:00–23:00
        $this->ana = $this->staffMember('Ana Recepción');
        $this->beto = $this->staffMember('Beto Recepción');
    }

    protected function staffMember(string $name): User
    {
        $u = User::create(['name' => $name, 'email' => uniqid().'@example.com']);
        app(ClubSetupService::class)->addMember($this->club, $u, [Role::Reception->value]);

        return $u;
    }

    protected function shift(string $date, string $start, string $end, array $users): StaffShift
    {
        return app(ShiftService::class)->save($this->club, ['date' => $date, 'starts_at' => $start, 'ends_at' => $end, 'user_ids' => array_map(fn ($u) => $u->id, $users)], $this->owner);
    }

    protected function coverage(string $date): array
    {
        $d = CarbonImmutable::parse($date);
        $svc = app(ShiftService::class);

        return $svc->coverage($this->club, $d, $svc->shifts($this->club, $d, $d));
    }

    public function test_coverage_reports_gaps_in_opening_hours(): void
    {
        $this->shift('2026-12-14', '08:00', '15:00', [$this->ana]);
        $this->shift('2026-12-14', '17:00', '23:00', [$this->beto]);

        $c = $this->coverage('2026-12-14');
        $this->assertFalse($c['covered']);
        $this->assertSame([['start' => '15:00', 'end' => '17:00', 'people' => 0]], $c['gaps']);

        $this->shift('2026-12-14', '15:00', '17:00', [$this->ana, $this->beto]);
        $this->assertTrue($this->coverage('2026-12-14')['covered']);
    }

    public function test_minimum_staff_setting_requires_more_people(): void
    {
        $this->club->update(['settings' => ['min_staff_on_duty' => 2]]);
        $this->shift('2026-12-14', '08:00', '23:00', [$this->ana]);
        $this->shift('2026-12-14', '18:00', '23:00', [$this->beto]);

        $c = $this->coverage('2026-12-14');
        $this->assertSame([['start' => '08:00', 'end' => '18:00', 'people' => 1]], $c['gaps']);
    }

    public function test_same_person_cannot_have_overlapping_shifts_and_only_staff_can_be_assigned(): void
    {
        $this->shift('2026-12-14', '08:00', '15:00', [$this->ana]);
        try {
            $this->shift('2026-12-14', '14:00', '20:00', [$this->ana]);
            $this->fail('Debió rechazar el choque');
        } catch (BusinessRuleException $e) {
            $this->assertStringContainsString('Ana Recepción', $e->getMessage());
        }

        $this->expectException(BusinessRuleException::class);
        $this->shift('2026-12-14', '15:00', '20:00', [$this->player()]);
    }

    public function test_report_counts_days_worked_and_absences(): void
    {
        $this->shift('2026-12-14', '08:00', '15:00', [$this->ana, $this->beto]);
        $this->shift('2026-12-14', '17:00', '20:00', [$this->ana]);   // mismo día: sigue siendo 1 día
        $absent = $this->shift('2026-12-15', '08:00', '15:00', [$this->ana]);
        $this->shift('2026-12-16', '08:00', '12:00', [$this->ana]);
        app(ShiftService::class)->setAttendance($absent, $this->ana->id, false);

        $rows = collect(app(ShiftService::class)->report($this->club, CarbonImmutable::parse('2026-12-01'), CarbonImmutable::parse('2026-12-31')))->keyBy('user.id');

        $this->assertSame(2, $rows[$this->ana->id]['days']);
        $this->assertSame(3, $rows[$this->ana->id]['shifts']);
        $this->assertSame(14.0, $rows[$this->ana->id]['hours']);
        $this->assertSame(1, $rows[$this->ana->id]['absences']);
        $this->assertSame(1, $rows[$this->beto->id]['days']);
    }

    public function test_copy_previous_week_skips_days_already_planned(): void
    {
        $this->shift('2026-12-07', '08:00', '15:00', [$this->ana]);
        $this->shift('2026-12-08', '08:00', '15:00', [$this->beto]);
        $this->shift('2026-12-15', '10:00', '18:00', [$this->ana]); // martes ya planificado

        $n = app(ShiftService::class)->copyPreviousWeek($this->club, CarbonImmutable::parse('2026-12-14'), $this->owner);

        $this->assertSame(1, $n);
        $this->assertTrue(StaffShift::whereDate('date', '2026-12-14')->exists());
        $this->assertSame(1, StaffShift::whereDate('date', '2026-12-15')->count());
    }

    public function test_pages_and_permissions(): void
    {
        $base = ['club' => $this->club->slug];
        $this->shift('2026-12-14', '08:00', '15:00', [$this->ana]);

        $this->actingAs($this->ana)->get(route('admin.shifts.index', $base))->assertOk();
        $this->actingAs($this->ana)->post(route('admin.shifts.store', $base), [])->assertForbidden();
        $this->actingAs($this->ana)->get(route('admin.shifts.report', $base))->assertForbidden();

        $this->actingAs($this->owner)->get(route('admin.shifts.report', $base))->assertOk();
        $this->actingAs($this->owner)->get(route('admin.shifts.export', $base))->assertOk();
        $this->actingAs($this->owner)->post(route('admin.shifts.store', $base), ['date' => '2026-12-14', 'starts_at' => '15:00', 'ends_at' => '23:00', 'user_ids' => [$this->beto->id]])
            ->assertSessionHas('success');
        $this->assertSame(2, StaffShift::count());
    }

    public function test_agregar_personal_desde_turnos(): void
    {
        $url = "/c/{$this->club->slug}/admin/turnos";
        // El dueño ve el botón con los perfiles que puede asignar; recepción no puede asignar perfiles.
        $this->actingAs($this->owner)->get($url)->assertOk()
            ->assertInertia(fn ($p) => $p->has('add_staff.roles.recepcion')->where('add_staff.assignable', fn ($a) => collect($a)->contains('recepcion')));
        $this->actingAs($this->ana)->get($url)->assertOk()->assertInertia(fn ($p) => $p->where('add_staff', null));

        // El alta vuelve a Turnos y la persona queda en el personal.
        $this->actingAs($this->owner)->from($url)->post("/c/{$this->club->slug}/admin/jugadores", [
            'name' => 'Carla Nueva', 'email' => 'carla@example.com', 'roles' => ['recepcion'],
        ])->assertRedirect($url);
        $this->assertTrue(collect(app(ShiftService::class)->staff($this->club))->pluck('name')->contains('Carla Nueva'));
    }
}
