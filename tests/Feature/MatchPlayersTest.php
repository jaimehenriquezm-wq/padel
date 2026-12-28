<?php

namespace Tests\Feature;

use App\Exceptions\BusinessRuleException;
use App\Models\Reservation;
use App\Services\MatchPlayersService;
use App\Services\PaymentService;
use App\Services\ReservationService;
use App\Support\Present;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class MatchPlayersTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected MatchPlayersService $players;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00'));
        $this->players = app(MatchPlayersService::class);
    }

    /** Punta 19:00, 90 min = $24.000 → $6.000 por jugador. */
    protected function reserve(array $mates = []): Reservation
    {
        return app(ReservationService::class)->create($this->club, [
            'court_id' => $this->courts[0]->id, 'starts_at' => '2026-12-15 19:00', 'minutes' => 90,
            'user_id' => $this->player('Titular')->id, 'participants' => $mates,
        ], $this->owner)->fresh(['participants']);
    }

    public function test_la_reserva_tiene_cuatro_cupos_y_dice_cuantos_faltan(): void
    {
        $r = $this->reserve([['user_id' => $this->player()->id], ['name' => 'Primo de Juan']]);

        $this->assertSame(4, $r->capacity());
        $this->assertSame(1, $this->players->missing($r));
        $slots = $this->players->slots($r);
        $this->assertSame([6000, 6000, 6000, 6000], array_column($slots, 'due'));
        $this->assertSame('Primo de Juan', $slots[2]['participant']->displayName());
        $this->assertNull($slots[3]['participant']);

        $this->players->setPlayer($r, 4, ['user_id' => $this->player()->id]);
        $this->assertSame(0, $this->players->missing($r->fresh(['participants'])));

        $list = Present::reservation($r->fresh(['participants', 'court', 'user']));
        $this->assertSame(0, $list['missing']);
    }

    public function test_un_americano_sube_el_valor_despues_de_pagado_y_cada_jugador_debe_la_diferencia(): void
    {
        $r = $this->reserve([['user_id' => $this->player()->id]]);
        $this->players->pay($r, 1, 6000, 'cash', $this->owner); // pagó la cancha normal

        // El americano se cobra a $10.000 por jugador: 4 × 10.000.
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/reservas/{$r->id}/valor", ['price' => 40000])
            ->assertSessionHas('success');
        $r = $r->fresh(['participants']);
        $this->assertSame(40000, (int) $r->total);
        $slots = $this->players->slots($r);
        $this->assertSame([10000, 10000, 10000, 10000], array_column($slots, 'due'));
        $this->assertSame([4000, 10000, 10000, 10000], array_column($slots, 'balance'));

        // No puede quedar bajo lo ya pagado.
        $this->players->pay($r, 2, 10000, 'cash', $this->owner);
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/reservas/{$r->id}/valor", ['price' => 12000])
            ->assertSessionHas('error');
        $this->assertSame(40000, (int) $r->fresh()->total);
    }

    public function test_cada_jugador_paga_su_parte(): void
    {
        $r = $this->reserve([['user_id' => $this->player()->id]]);
        $this->players->pay($r, 1, 6000, 'cash', $this->owner);
        $this->players->pay($r, 2, 2000, 'transfer', $this->owner);

        $r->refresh();
        $this->assertSame(8000, $r->paid);
        $slots = $this->players->slots($r->load('participants'));
        $this->assertSame([0, 4000, 6000, 6000], array_column($slots, 'balance'));

        // No se le cobra más de su parte.
        $this->expectException(BusinessRuleException::class);
        $this->players->pay($r, 1, 1000, 'cash', $this->owner);
    }

    public function test_descuento_o_invitacion_por_jugador(): void
    {
        $r = $this->reserve([['name' => 'Invitada'], ['user_id' => $this->player()->id]]);
        $this->players->setDiscount($r, 2, 6000, 'Invitado', $this->owner);
        $this->players->setDiscount($r, 3, 3000, 'Socio', $this->owner);

        $r->refresh();
        $this->assertSame(9000, $r->discount);
        $this->assertSame(15000, $r->total);
        $slots = $this->players->slots($r->load('participants'));
        $this->assertSame([6000, 0, 3000, 6000], array_column($slots, 'due'));

        // Al quitar el descuento vuelve el total.
        $this->players->setDiscount($r, 2, 0, null, $this->owner);
        $this->assertSame(21000, $r->fresh()->total);

        $this->expectException(BusinessRuleException::class);
        $this->players->setDiscount($r, 3, 1000, '', $this->owner);
    }

    public function test_pago_de_la_cancha_completa_cubre_a_todos(): void
    {
        $r = $this->reserve([['user_id' => $this->player()->id]]);
        app(PaymentService::class)->register($r, 24000, 'cash', $this->owner);

        $slots = $this->players->slots($r->fresh('participants'));
        $this->assertSame([0, 0, 0, 0], array_column($slots, 'balance'));
    }

    public function test_reglas_de_los_cupos(): void
    {
        $mate = $this->player();
        $r = $this->reserve([['user_id' => $mate->id]]);

        // El mismo jugador no puede estar dos veces.
        try {
            $this->players->setPlayer($r, 3, ['user_id' => $mate->id]);
            $this->fail('Debió rechazar al jugador repetido');
        } catch (BusinessRuleException) {
        }

        // Quien ya pagó no se quita sin reembolsar.
        $this->players->pay($r, 2, 6000, 'cash', $this->owner);
        try {
            $this->players->clearPlayer($r, 2);
            $this->fail('Debió exigir reembolso');
        } catch (BusinessRuleException) {
        }

        // Cambiar al jugador 1 cambia el titular.
        $this->players->setPlayer($r, 1, ['name' => 'Nuevo Titular', 'phone' => '+56911112222']);
        $this->assertSame('Nuevo Titular', $r->fresh()->holderName());

        $this->expectException(BusinessRuleException::class);
        $this->players->clearPlayer($r, 1);
    }

    public function test_rutas_y_permisos(): void
    {
        $r = $this->reserve();
        $base = "/c/{$this->club->slug}/admin/reservas/{$r->id}";
        $mate = $this->player();

        $this->actingAs($this->owner)->put("$base/jugadores/2", ['user_id' => $mate->id])->assertSessionHas('success');
        $this->actingAs($this->owner)->post("$base/pagos", ['amount' => 6000, 'method' => 'cash', 'slot' => 2])->assertSessionHas('success');
        $this->actingAs($this->owner)->getJson($base)->assertOk()
            ->assertJsonPath('slots.1.player.user_id', $mate->id)
            ->assertJsonPath('slots.1.balance', 0)
            ->assertJsonPath('payments.0.player', $mate->name);

        $this->actingAs($this->owner)->get("/c/{$this->club->slug}/admin/reservas/lista?por_armar=1")->assertOk();

        // El jugador anotado ve el partido en su cuenta.
        $this->actingAs($mate)->get("/c/{$this->club->slug}/mi-cuenta")->assertOk()
            ->assertInertia(fn ($p) => $p->where('upcoming.0.id', $r->id)->where('upcoming.0.can_cancel', false));
    }
}
