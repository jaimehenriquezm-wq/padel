<?php

namespace App\Models;

use App\Casts\UppercaseName;
use App\Enums\RegistrationStatus;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

/** Inscripción: una pareja (o un jugador en americanos individuales). */
class TournamentRegistration extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['status' => 'pending', 'price' => 0, 'discount' => 0, 'paid' => 0, 'looking_for_partner' => false];

    protected function casts(): array
    {
        return ['team_name' => UppercaseName::class, 'status' => RegistrationStatus::class, 'looking_for_partner' => 'boolean', 'unavailability' => 'array'];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(TournamentCategory::class, 'tournament_category_id');
    }

    public function player1(): BelongsTo
    {
        return $this->belongsTo(User::class, 'player1_id');
    }

    public function player2(): BelongsTo
    {
        return $this->belongsTo(User::class, 'player2_id');
    }

    /** Consumos vigentes anotados a la pareja (bebidas, grips…). */
    public function extras(): HasMany
    {
        return $this->hasMany(Sale::class, 'tournament_registration_id')->withoutGlobalScopes()->whereNull('voided_at')->orderBy('id');
    }

    public function payments(): MorphMany
    {
        return $this->morphMany(Payment::class, 'payable');
    }

    public function name(): string
    {
        if ($this->team_name) {
            return $this->team_name;
        }
        $names = array_filter([$this->player1?->shortName(), $this->player2?->shortName()]);

        return implode(' / ', $names) ?: 'Por definir';
    }

    public function fullName(): string
    {
        return implode(' / ', array_filter([$this->player1?->name, $this->player2?->name]));
    }

    public function playerIds(): array
    {
        return array_values(array_filter([$this->player1_id, $this->player2_id]));
    }

    public function isActive(): bool
    {
        return in_array($this->status, [RegistrationStatus::Pending, RegistrationStatus::Confirmed], true);
    }

    public function amountDue(): int
    {
        // Valor menos la rebaja (si la hay).
        return $this->status === RegistrationStatus::Withdrawn ? 0 : max(0, (int) $this->price - (int) $this->discount);
    }

    public function balance(): int
    {
        return max(0, $this->amountDue() - (int) $this->paid);
    }

    public function recalculatePaid(): void
    {
        $this->paid = (int) $this->payments()->where('status', 'paid')->sum('amount');
        if ($this->status === RegistrationStatus::Pending && $this->paid >= $this->amountDue()) {
            $this->status = RegistrationStatus::Confirmed;
        }
        $this->saveQuietly();
    }
}
