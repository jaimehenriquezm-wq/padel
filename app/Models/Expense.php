<?php

namespace App\Models;

use App\Enums\ExpenseCategory;
use App\Enums\ExpenseKind;
use App\Enums\PaymentMethod;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Expense extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected static function booted(): void
    {
        // Sin tipo explícito, toma el que sugiere la categoría (internet = fijo, luz = variable…).
        static::creating(function (Expense $e) {
            $e->kind ??= ($e->category instanceof ExpenseCategory ? $e->category : ExpenseCategory::from($e->category))->kind();
        });
    }

    protected function casts(): array
    {
        return ['spent_on' => 'date', 'category' => ExpenseCategory::class, 'kind' => ExpenseKind::class, 'method' => PaymentMethod::class];
    }

    public function cashRegister(): BelongsTo
    {
        return $this->belongsTo(CashRegister::class);
    }

    public function settlement(): BelongsTo
    {
        return $this->belongsTo(CoachSettlement::class, 'coach_settlement_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
