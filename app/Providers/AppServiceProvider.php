<?php

namespace App\Providers;

use App\Enums\Permission;
use App\Services\ProfileService;
use App\Support\CurrentClub;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\ServiceProvider;
use Symfony\Component\Mailer\Bridge\Brevo\Transport\BrevoTransportFactory;
use Symfony\Component\Mailer\Transport\Dsn;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Un solo club activo por petición.
        $this->app->scoped(CurrentClub::class);
        // Permisos calculados una vez por petición.
        $this->app->scoped(ProfileService::class);
    }

    public function boot(): void
    {
        Carbon::setLocale('es');
        CarbonImmutable::setLocale('es');
        Date::use(CarbonImmutable::class);

        // Correo por la API de Brevo (MAIL_MAILER=brevo + BREVO_API_KEY).
        Mail::extend('brevo', fn (array $config) => (new BrevoTransportFactory)->create(
            new Dsn('brevo+api', 'default', $config['key'] ?? '')
        ));

        // Los permisos del catálogo funcionan con Gate: $user->can('finance.view'), @can, authorize().
        Gate::before(fn ($user, string $ability) => Permission::tryFrom($ability) ? $user->hasPermission($ability) : null);

        // Correos de cuenta en español.
        ResetPassword::toMailUsing(function ($user, string $token) {
            $minutes = (int) config('auth.passwords.'.config('auth.defaults.passwords').'.expire');

            return (new MailMessage)
                ->subject('Crea una nueva contraseña para Padelea')
                ->greeting('Hola '.$user->name.',')
                ->line('Recibimos una solicitud para cambiar la contraseña de tu cuenta.')
                ->action('Crear nueva contraseña', route('password.reset', ['token' => $token, 'email' => $user->getEmailForPasswordReset()]))
                ->line("El enlace vale por {$minutes} minutos.")
                ->line('Si no lo pediste, ignora este correo: tu contraseña sigue igual.');
        });

        VerifyEmail::toMailUsing(fn ($user, string $url) => (new MailMessage)
            ->subject('Confirma tu correo en Padelea')
            ->greeting('¡Hola '.$user->name.'!')
            ->line('Gracias por crear tu cuenta. Confirma tu correo para poder reservar canchas e inscribirte en torneos.')
            ->action('Confirmar mi correo', $url)
            ->line('Si no creaste una cuenta, ignora este correo.'));
    }
}
