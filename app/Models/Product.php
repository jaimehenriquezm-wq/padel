<?php

namespace App\Models;

use App\Enums\ProductCategory;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Producto del catálogo del club (paletas, pelotas, bebidas, arriendos). */
class Product extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected $attributes = ['track_stock' => true, 'stock' => 0, 'active' => true, 'category' => 'other'];

    protected function casts(): array
    {
        return ['category' => ProductCategory::class, 'track_stock' => 'boolean', 'active' => 'boolean', 'stock' => 'integer',
            'price' => 'integer', 'cost' => 'integer', 'min_stock' => 'integer'];
    }

    public function movements(): HasMany
    {
        return $this->hasMany(StockMovement::class)->latest('id');
    }

    public function sales(): HasMany
    {
        return $this->hasMany(Sale::class);
    }

    /** Queda poco: en o bajo el mínimo definido (sin mínimo, solo cuando se agota). */
    public function isLow(): bool
    {
        return $this->track_stock && $this->stock <= (int) ($this->min_stock ?? 0);
    }
}
