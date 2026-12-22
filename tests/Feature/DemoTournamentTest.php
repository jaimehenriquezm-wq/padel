<?php

namespace Tests\Feature;

use App\Console\Commands\DemoTournament;
use App\Models\ClubMembership;
use App\Models\Tournament;
use App\Models\TournamentCategory;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class DemoTournamentTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    public function test_creates_hidden_demo_tournament_with_players_without_email_and_deletes_it(): void
    {
        $this->buildClub();
        $real = $this->player('Jugador Real');
        $users = User::count();

        $this->artisan('padelea:torneo-prueba', ['club' => $this->club->slug, '--categorias' => 2, '--parejas' => 5, '--desde' => '2027-03-03'])->assertSuccessful();

        $t = Tournament::withoutGlobalScopes()->latest('id')->first();
        $this->assertFalse($t->is_public);
        $this->assertFalse($t->awards_ranking);
        $this->assertSame('2027-03-07', $t->ends_on->toDateString());
        $this->assertSame(10, TournamentRegistration::withoutGlobalScopes()->count());
        $this->assertSame($users + 20, User::count());
        // Los inventados no tienen correo: el sistema no les envía nada.
        $this->assertSame(0, User::where('id', '>', $real->id)->whereNotNull('email')->count());
        $this->assertSame(20, ClubMembership::where('notes', DemoTournament::MARK)->count());

        $this->artisan('padelea:torneo-prueba', ['club' => $this->club->slug, '--borrar' => $t->slug])->assertSuccessful();
        $this->assertSame($users, User::count());
        $this->assertNull(Tournament::withoutGlobalScopes()->find($t->id));
        $this->assertNotNull($real->fresh());
    }

    public function test_draw_all_categories_at_once_skips_the_ones_that_cannot(): void
    {
        $this->buildClub();
        $this->artisan('padelea:torneo-prueba', ['club' => $this->club->slug, '--categorias' => 2, '--parejas' => 5, '--desde' => '2027-03-03'])->assertSuccessful();
        $t = Tournament::withoutGlobalScopes()->latest('id')->first();
        $empty = TournamentCategory::create(['club_id' => $this->club->id, 'tournament_id' => $t->id, 'name' => 'Vacía', 'format' => 'groups_knockout']);

        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/torneos/{$t->slug}/sorteo")
            ->assertSessionHas('success', fn ($m) => str_contains($m, 'Sorteadas: 3ª Varones, 4ª Varones.') && str_contains($m, 'Sin sortear: Vacía'));
        foreach ($t->categories()->withoutGlobalScopes()->get() as $c) {
            $this->assertSame($c->id !== $empty->id, $c->matches()->exists(), $c->name);
        }

        // Ya sorteadas: no hay nada más que sortear.
        $empty->delete();
        $this->actingAs($this->owner)->post("/c/{$this->club->slug}/admin/torneos/{$t->slug}/sorteo")->assertSessionHas('error');
    }
}
