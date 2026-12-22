<?php

namespace App\Models;

use App\Enums\ClubEdition;
use App\Enums\ClubStatus;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Storage;

class Club extends Model
{
    use SoftDeletes;

    /** Políticas por defecto; cada club las sobrescribe en settings. */
    /** Subdominios que no pueden ser de un club (padelea.cl los usa o podría usarlos). */
    public const RESERVED_SLUGS = ['www', 'admin', 'api', 'app', 'mail', 'correo', 'smtp', 'ftp', 'static', 'cdn', 'assets',
        'plataforma', 'soporte', 'ayuda', 'blog', 'dev', 'staging', 'test', 'demo'];

    /**
     * Club de una pantalla de acceso (login, registro): el de ?club= o, con subdominios, el del host.
     */
    public static function forAuthPage(Request $request): ?self
    {
        $slug = $request->query('club');
        $domain = config('padelea.domain');
        if (! $slug && $domain && str_ends_with($request->getHost(), '.'.$domain)) {
            $slug = substr($request->getHost(), 0, -strlen('.'.$domain));
        }

        return is_string($slug) && $slug !== '' ? static::where('slug', $slug)->first() : null;
    }

    /** Reserva en línea visible para los jugadores: la modalidad la incluye y el club la tiene activa. */
    public function bookingOpen(): bool
    {
        return $this->edition->hasBookings() && $this->online_booking_enabled;
    }

    public const DEFAULT_SETTINGS = [
        'max_advance_days' => 7,
        'member_max_advance_days' => 14,
        'free_cancel_hours' => 24,
        'late_cancel_charge_percent' => 100,
        'max_active_reservations' => 3,
        'slot_minutes' => 30,
        'buffer_minutes' => 0,
        'ranking_validity_months' => 12,
        'reminder_hours' => 3,
        'min_staff_on_duty' => 1,
        // Hora en que termina la jornada de caja: lo cobrado antes de esa hora cuenta para el día anterior (0 = medianoche).
        'day_cutoff_hour' => 4,
        // Correos de reserva: por defecto sólo avisan la cancha y la hora, sin el valor.
        'reservation_email_price' => false,
        // Los jugadores deben dejar su teléfono para crear la cuenta, reservar en línea e inscribirse en torneos.
        'require_phone' => true,
        'players_per_court' => 4,
        // Torneos y ranking (ver App\Services\Tournament\EligibilityService y RankingService).
        'titles_to_promote' => 2,
        'category_eligibility' => 'average',
        'ask_player_category' => true,
        // Escalas de categorías de jugador, de la mejor a la más baja. Vacío = 1ª … 6ª (ver App\Support\PlayerCategory).
        'category_scales' => [],
        // A qué categoría de varones equivale la mejor de damas (4 = «Damas A» juega como 4ª, «Damas B» como 5ª…). 0 = no se comparan.
        'women_top_equals' => 4,
        // Texto libre en la página del ranking: premios de fin de año, auspiciadores, cómo se suman puntos.
        'ranking_description' => '',
        'ranking_size_scale' => [['min_teams' => 2, 'percent' => 40], ['min_teams' => 6, 'percent' => 70], ['min_teams' => 12, 'percent' => 100]],
    ];

    protected $guarded = ['id'];

    protected $attributes = ['status' => 'trial', 'edition' => 'full', 'timezone' => 'America/Santiago', 'currency' => 'CLP', 'primary_color' => '#0f766e', 'billing_cycle' => 'monthly', 'plan_price' => 0, 'flow_sandbox' => true, 'online_booking_enabled' => true];

    protected $hidden = ['flow_api_key', 'flow_secret_key'];

    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'status' => ClubStatus::class,
            'edition' => ClubEdition::class,
            'trial_ends_on' => 'date',
            'paid_until' => 'date',
            'latitude' => 'float',
            'longitude' => 'float',
            'flow_api_key' => 'encrypted',
            'flow_secret_key' => 'encrypted',
            'flow_sandbox' => 'boolean',
            'online_booking_enabled' => 'boolean',
        ];
    }

    public function setting(string $key, mixed $default = null): mixed
    {
        return Arr::get($this->settings ?? [], $key, self::DEFAULT_SETTINGS[$key] ?? $default);
    }

    public function getRouteKeyName(): string
    {
        return 'slug';
    }

    public function logoUrl(): ?string
    {
        return $this->logo_path ? Storage::disk('public')->url($this->logo_path) : null;
    }

    public function coverUrl(): ?string
    {
        return $this->cover_path ? Storage::disk('public')->url($this->cover_path) : null;
    }

    public function whatsappUrl(?string $text = null): ?string
    {
        if (! $this->whatsapp) {
            return null;
        }
        $number = preg_replace('/\D+/', '', $this->whatsapp);

        return 'https://wa.me/'.$number.($text ? '?text='.rawurlencode($text) : '');
    }

    public function instagramUrl(): ?string
    {
        if (! $this->instagram) {
            return null;
        }

        return str_starts_with($this->instagram, 'http')
            ? $this->instagram
            : 'https://instagram.com/'.ltrim($this->instagram, '@');
    }

    public function isOperational(): bool
    {
        return $this->status !== ClubStatus::Suspended;
    }

    // ── Relaciones ──────────────────────────────────────────────────────

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'club_user')
            ->using(ClubMembership::class)
            ->withPivot(['id', 'roles', 'category', 'side', 'is_member', 'member_until', 'notes', 'active'])
            ->withTimestamps();
    }

    /** Usuarios del club que tienen un rol dado. */
    public function usersWithRole(Role $role)
    {
        return $this->members()->whereJsonContains('club_user.roles', $role->value);
    }

    /** Club Padelea que organiza los campeonatos de este club (si fue dado de alta como club externo). */
    public function organizer(): BelongsTo
    {
        return $this->belongsTo(Club::class, 'organizer_club_id');
    }

    /** Clubes externos cuyos campeonatos gestiona este club. */
    public function partnerClubs(): HasMany
    {
        return $this->hasMany(Club::class, 'organizer_club_id');
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(ClubMembership::class);
    }

    public function clubMemberships(): HasMany
    {
        return $this->memberships();
    }

    public function coachProfiles(): HasMany
    {
        return $this->hasMany(CoachProfile::class);
    }

    public function courts(): HasMany
    {
        return $this->hasMany(Court::class);
    }

    public function openingHours(): HasMany
    {
        return $this->hasMany(OpeningHour::class);
    }

    public function specialDays(): HasMany
    {
        return $this->hasMany(SpecialDay::class);
    }

    public function rates(): HasMany
    {
        return $this->hasMany(Rate::class);
    }

    public function courtBlocks(): HasMany
    {
        return $this->hasMany(CourtBlock::class);
    }

    public function reservations(): HasMany
    {
        return $this->hasMany(Reservation::class);
    }

    public function reservationSeries(): HasMany
    {
        return $this->hasMany(ReservationSeries::class);
    }

    public function classGroups(): HasMany
    {
        return $this->hasMany(ClassGroup::class);
    }

    public function cashRegisters(): HasMany
    {
        return $this->hasMany(CashRegister::class);
    }

    public function cashHandovers(): HasMany
    {
        return $this->hasMany(CashHandover::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function sales(): HasMany
    {
        return $this->hasMany(Sale::class);
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class);
    }

    public function coachSettlements(): HasMany
    {
        return $this->hasMany(CoachSettlement::class);
    }

    public function sanctions(): HasMany
    {
        return $this->hasMany(Sanction::class);
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class);
    }

    public function tournaments(): HasMany
    {
        return $this->hasMany(Tournament::class);
    }

    public function tournamentCategories(): HasMany
    {
        return $this->hasMany(TournamentCategory::class);
    }

    public function tournamentRegistrations(): HasMany
    {
        return $this->hasMany(TournamentRegistration::class);
    }

    public function tournamentMatches(): HasMany
    {
        return $this->hasMany(TournamentMatch::class);
    }

    public function rankingPointRules(): HasMany
    {
        return $this->hasMany(RankingPointRule::class);
    }

    public function rankingPoints(): HasMany
    {
        return $this->hasMany(RankingPoint::class);
    }

    public function subscriptionPayments(): HasMany
    {
        return $this->hasMany(SubscriptionPayment::class);
    }

    public function draws(): HasMany
    {
        return $this->hasMany(Draw::class);
    }
}
