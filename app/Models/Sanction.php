<?php

namespace App\Models;

use App\Enums\SanctionReason;
use App\Enums\SanctionScope;
use App\Enums\SanctionType;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Sanction extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['scope' => 'all', 'confirmed' => true, 'auto_suggested' => false];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'lifted_at' => 'datetime',
            'auto_suggested' => 'boolean',
            'confirmed' => 'boolean',
            'type' => SanctionType::class,
            'scope' => SanctionScope::class,
            'reason' => SanctionReason::class,
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function applier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'applied_by');
    }

    public function lifter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'lifted_by');
    }

    /** Sanciones que bloquean hoy: confirmadas, no levantadas, vigentes y que no son advertencia. */
    public function scopeActiveBlocking(Builder $q, $at = null): Builder
    {
        $at ??= now();

        return $q->where('confirmed', true)
            ->whereNull('lifted_at')
            ->where('type', '!=', SanctionType::Warning->value)
            ->where('starts_at', '<=', $at)
            ->where(fn ($w) => $w->whereNull('ends_at')->orWhere('ends_at', '>', $at));
    }

    public function isActive(): bool
    {
        return $this->confirmed
            && $this->lifted_at === null
            && $this->type !== SanctionType::Warning
            && $this->starts_at->lte(now())
            && ($this->ends_at === null || $this->ends_at->isFuture());
    }

    public function statusLabel(): string
    {
        return match (true) {
            ! $this->confirmed => 'Sugerida',
            $this->lifted_at !== null => 'Levantada',
            $this->type === SanctionType::Warning => 'Registrada',
            $this->starts_at->isFuture() => 'Programada',
            $this->ends_at !== null && $this->ends_at->isPast() => 'Cumplida',
            default => 'Vigente',
        };
    }

    public function summary(): string
    {
        $until = $this->ends_at ? 'hasta el '.$this->ends_at->format('d/m/Y') : 'hasta nuevo aviso';

        return $this->type->getLabel().' ('.$this->scope->getLabel().') '.$until.' · '.$this->reason->getLabel();
    }
}
