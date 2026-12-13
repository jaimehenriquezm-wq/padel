<?php

namespace App\Support;

use App\Models\Club;

/**
 * Club activo de la petición (panel del club, sitio público o portal).
 * Lo fija un middleware; el trait BelongsToClub lo usa para filtrar y asignar club_id.
 */
class CurrentClub
{
    protected ?Club $club = null;

    public function set(?Club $club): void
    {
        $this->club = $club;
    }

    public function get(): ?Club
    {
        return $this->club;
    }

    public function id(): ?int
    {
        return $this->club?->id;
    }

    public function has(): bool
    {
        return $this->club !== null;
    }

    /** Ejecuta un callback con otro club activo y restaura el anterior. */
    public function as(?Club $club, callable $callback): mixed
    {
        $previous = $this->club;
        $this->club = $club;

        try {
            return $callback();
        } finally {
            $this->club = $previous;
        }
    }
}
