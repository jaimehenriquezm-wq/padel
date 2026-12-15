<?php

namespace App\Models;

use App\Models\Concerns\BelongsToClub;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/** Turno de trabajo del personal del club (recepción, encargado…) en un día y tramo horario. */
class StaffShift extends Model
{
    use BelongsToClub;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['date' => 'date'];
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'staff_shift_user')->withPivot('attended')->orderBy('name');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public static function toMinutes(string $hhmm): int
    {
        [$h, $m] = array_map('intval', explode(':', $hhmm));

        return $h * 60 + $m;
    }

    public function startMinute(): int
    {
        return self::toMinutes($this->starts_at);
    }

    /** Un término igual o anterior al inicio (por ejemplo «00:00» o «02:00») es del día siguiente: se cuenta pasado 24:00. */
    public function endMinute(): int
    {
        $end = self::toMinutes($this->ends_at);

        return $end <= $this->startMinute() ? $end + 24 * 60 : $end;
    }

    public function minutes(): int
    {
        return max(0, $this->endMinute() - $this->startMinute());
    }
}
