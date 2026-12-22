<?php

namespace App\Models;

use App\Enums\ProductCategory;
use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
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
            'price' => 'integer', 'cost' => 'integer', 'min_stock' => 'integer',
            'portions' => 'integer', 'open_portions' => 'integer'];
    }

    public function movements(): HasMany
    {
        return $this->hasMany(StockMovement::class)->latest('id');
    }

    /** Producto del que sale su stock cuando se vende por partes (p. ej. un tarro para «1/4 de tarro»). */
    public function stockSource(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'stock_source_id')->withoutGlobalScopes();
    }

    public function sellsByPortions(): bool
    {
        return $this->stock_source_id !== null && (int) $this->portions > 1;
    }

    /**
     * Unidades que se pueden vender hoy, o null si no lleva control.
     * Si se vende por partes: las que quedan del abierto más las de los cerrados del producto de origen.
     */
    public function availableStock(): ?int
    {
        if ($this->sellsByPortions()) {
            $source = $this->stockSource;

            return $source && $source->track_stock ? (int) $this->open_portions + max(0, $source->stock) * (int) $this->portions : null;
        }

        return $this->track_stock ? $this->stock : null;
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
