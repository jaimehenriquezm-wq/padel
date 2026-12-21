<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\PasswordChangedNotification;
use App\Support\ReturnTo;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Tests\Concerns\BuildsClub;
use Tests\TestCase;

class AccountTest extends TestCase
{
    use BuildsClub, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildClub();
        Notification::fake();
    }

    public function test_register_from_a_club_joins_it_sends_verification_and_returns(): void
    {
        $volver = '/c/'.$this->club->slug.'/reservar';
        $this->get(route('register', ['volver' => $volver, 'club' => $this->club->slug]))->assertOk();

        $this->post(route('register'), [
            'name' => 'Paula Nueva', 'email' => 'paula@example.com', 'phone' => '+56 9 1234 5678', 'password' => 'clave-segura-1', 'password_confirmation' => 'clave-segura-1',
            'club' => $this->club->slug,
        ])->assertRedirect(url($volver));

        $user = User::where('email', 'paula@example.com')->first();
        $this->assertNotNull($user->membershipIn($this->club));
        $this->assertFalse($user->hasVerifiedEmail());
        Notification::assertSentTo($user, VerifyEmail::class);
    }

    public function test_registering_from_padelea_home_offers_the_club_and_its_category(): void
    {
        $this->get(route('register'))->assertOk()->assertInertia(fn ($p) => $p
            ->where('clubs.0.slug', $this->club->slug)
            ->where('clubs.0.ask_category', true));

        $this->post(route('register'), [
            'name' => 'Rafaela Nueva', 'email' => 'rafa@example.com', 'phone' => '+56 9 1234 5678', 'password' => 'clave-segura-1', 'password_confirmation' => 'clave-segura-1',
            'club' => $this->club->slug, 'category' => '5ª',
        ])->assertRedirect();

        $m = User::where('email', 'rafa@example.com')->first()->membershipIn($this->club);
        $this->assertNotNull($m);
        $this->assertSame('5ª', $m->category);
    }

    public function test_club_site_registration_does_not_list_other_clubs(): void
    {
        $this->get(route('register', ['club' => $this->club->slug]))->assertInertia(fn ($p) => $p->where('clubs', []));
    }

    public function test_unverified_player_cannot_book_until_confirming_email(): void
    {
        config(['mail.default' => 'smtp']); // con un servicio de correo real
        $user = $this->player();
        $this->actingAs($user)->post(route('club.booking.store', ['club' => $this->club->slug]), [
            'court_id' => $this->courts[0]->id, 'date' => now()->addDay()->toDateString(), 'time' => '10:00', 'minutes' => 90,
        ])->assertSessionHas('error', fn ($m) => str_contains($m, 'Confirma tu correo'));

        $url = URL::temporarySignedRoute('verification.verify', now()->addHour(), ['id' => $user->id, 'hash' => sha1($user->email)]);
        $this->actingAs($user)->get($url)->assertRedirect();
        $this->assertTrue($user->fresh()->hasVerifiedEmail());
    }

    public function test_sin_servicio_de_correo_no_se_exige_confirmar(): void
    {
        config(['mail.default' => 'log']); // el correo de confirmación nunca llegaría
        $user = $this->player();
        $this->assertFalse($user->mustConfirmEmail());
        $this->actingAs($user)->post(route('club.booking.store', ['club' => $this->club->slug]), [
            'court_id' => $this->courts[0]->id, 'date' => now()->addDay()->toDateString(), 'time' => '10:00', 'minutes' => 90,
        ])->assertSessionMissing('error');
    }

    public function test_forgot_and_reset_password_by_email(): void
    {
        $user = $this->player();
        $this->post(route('password.email'), ['email' => $user->email])
            ->assertSessionHas('status', 'Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña.');
        // No revela si un correo existe.
        $this->post(route('password.email'), ['email' => 'nadie@example.com'])->assertSessionHas('status');

        $token = null;
        Notification::assertSentTo($user, ResetPassword::class, function ($n) use (&$token, $user) {
            $token = $n->token;
            $mail = $n->toMail($user);
            $this->assertSame('Crea una nueva contraseña para Padelea', $mail->subject);

            return true;
        });

        $this->post(route('password.store'), ['token' => $token, 'email' => $user->email, 'password' => 'otra-clave-99', 'password_confirmation' => 'otra-clave-99'])
            ->assertRedirect(route('login'));
        $this->assertTrue(auth()->attempt(['email' => $user->email, 'password' => 'otra-clave-99']));
        Notification::assertSentTo($user, PasswordChangedNotification::class);
    }

    public function test_change_password_from_settings(): void
    {
        $user = $this->player();
        $user->update(['password' => 'clave-actual-1']);

        $this->actingAs($user)->from(route('password.edit'))->put(route('password.update'), [
            'current_password' => 'equivocada', 'password' => 'nueva-clave-22', 'password_confirmation' => 'nueva-clave-22',
        ])->assertSessionHasErrors(['current_password' => 'La contraseña actual no es correcta.']);

        $this->actingAs($user)->put(route('password.update'), [
            'current_password' => 'clave-actual-1', 'password' => 'nueva-clave-22', 'password_confirmation' => 'nueva-clave-22',
        ])->assertSessionHas('success');
        Notification::assertSentTo($user, PasswordChangedNotification::class);
    }

    public function test_login_con_club_entrega_el_club_completo(): void
    {
        // Antes llegaba solo el slug y la pantalla quedaba en blanco (Ziggy sin «club»).
        $this->get(route('login', ['club' => $this->club->slug]))->assertOk()
            ->assertInertia(fn ($p) => $p->where('club.slug', $this->club->slug)->has('club.name')->has('club.color'));
    }

    public function test_login_returns_to_where_the_player_was(): void
    {
        $user = $this->player();
        $user->update(['password' => 'clave-actual-1']);
        $volver = '/c/'.$this->club->slug.'/torneos';

        $this->get(route('login', ['volver' => $volver]))->assertOk();
        $this->post(route('login'), ['email' => $user->email, 'password' => 'clave-actual-1'])->assertRedirect(url($volver));
    }

    public function test_return_path_rejects_other_sites(): void
    {
        $this->assertNull(ReturnTo::safePath('https://malicioso.com'));
        $this->assertNull(ReturnTo::safePath('//malicioso.com/x'));
        $this->assertNull(ReturnTo::safePath('/\\malicioso.com'));
        $this->assertSame('/c/club/reservar?fecha=2026-12-15', ReturnTo::safePath('/c/club/reservar?fecha=2026-12-15'));
    }

    public function test_phone_is_required_to_register_and_book_unless_club_turns_it_off(): void
    {
        $data = ['name' => 'Sin Fono', 'email' => 'sinfono@example.com', 'password' => 'clave-segura-1', 'password_confirmation' => 'clave-segura-1', 'club' => $this->club->slug];
        $this->post(route('register'), $data)->assertSessionHasErrors('phone');
        $this->post(route('register'), $data + ['phone' => '123'])->assertSessionHasErrors('phone');
        $this->assertDatabaseMissing('users', ['email' => 'sinfono@example.com']);

        // Una cuenta antigua sin teléfono no puede reservar en línea.
        $old = $this->player('Antigua');
        $old->forceFill(['phone' => null, 'email_verified_at' => now()])->save();
        $this->actingAs($old)->post("/c/{$this->club->slug}/reservar", [])->assertSessionHas('error', fn ($m) => str_contains($m, 'Falta tu teléfono'));
        auth()->logout();

        $this->club->update(['settings' => ['require_phone' => false]]);
        $this->post(route('register'), $data)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('users', ['email' => 'sinfono@example.com']);
    }
}
