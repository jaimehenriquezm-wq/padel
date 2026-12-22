<?php

namespace Tests\Feature;

use App\Console\Commands\DemoTournament;
use App\Models\ClubMembership;
use App\Models\Tournament;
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
}
