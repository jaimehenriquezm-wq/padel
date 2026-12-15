<?php

namespace App\Services;

use App\Enums\ClubEdition;
use App\Enums\Role;
use App\Exceptions\BusinessRuleException;
use App\Models\AuditLog;
use App\Models\Club;
use App\Models\Court;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Clubes externos: clubes que no usan Padelea en el día a día y cuyos campeonatos organiza un club Padelea
 * (por ejemplo, Padelíssimo arma un torneo en otro club). Se crean en modalidad «Solo torneos» y quien los crea
 * queda como dueño, así gestiona sus torneos desde el selector de club del panel.
 */
class PartnerClubService
{
    public function __construct(protected ClubSetupService $setup, protected InvitationService $invitations) {}

    public function canOrganize(Club $organizer, User $user): bool
    {
        return $organizer->edition === ClubEdition::Full && ($user->is_superadmin || $user->isOwner($organizer));
    }

    /**
     * @param  array{name:string, slug:string, city?:?string, commune?:?string, address?:?string, phone?:?string, courts:int,
     *               contact_name?:?string, contact_email?:?string}  $data
     */
    public function create(Club $organizer, User $by, array $data): Club
    {
        if (! $this->canOrganize($organizer, $by)) {
            throw new BusinessRuleException('Solo el dueño de un club Padelea puede dar de alta clubes externos.');
        }
        if (Club::withTrashed()->where('slug', $data['slug'])->exists()) {
            throw new BusinessRuleException("La dirección «{$data['slug']}» ya está en uso. Elige otra.");
        }

        $club = DB::transaction(function () use ($organizer, $by, $data) {
            $club = $this->setup->create([
                'name' => trim($data['name']),
                'slug' => $data['slug'],
                'city' => $data['city'] ?? null,
                'commune' => $data['commune'] ?? null,
                'address' => $data['address'] ?? null,
                'phone' => $data['phone'] ?? null,
                'primary_color' => $organizer->primary_color,
                'edition' => ClubEdition::Tournaments->value,
                'organizer_club_id' => $organizer->id,
                'online_booking_enabled' => false,
                'admin_email' => $by->email,
            ]);
            $this->setup->addMember($club, $by, [Role::Owner->value]);

            foreach (range(1, max(1, min(30, (int) $data['courts']))) as $n) {
                Court::create(['club_id' => $club->id, 'name' => "Cancha {$n}", 'sort' => $n, 'durations' => [60, 90]]);
            }

            AuditLog::create([
                'club_id' => $organizer->id, 'user_id' => $by->id, 'action' => 'partner_club.created',
                'auditable_type' => $club->getMorphClass(), 'auditable_id' => $club->id,
                'description' => "Club externo dado de alta: {$club->name} (solo torneos)",
            ]);

            return $club;
        });

        // Contacto del club externo: entra como encargado del club.
        if (! empty($data['contact_email'])) {
            $contact = User::firstOrCreate(['email' => mb_strtolower($data['contact_email'])], ['name' => $data['contact_name'] ?: $data['contact_email'], 'password' => str()->random(32)]);
            if ($contact->id !== $by->id) {
                $this->setup->addMember($club, $contact, [Role::Admin->value]);
                // Solo a quien no tiene cuenta: el correo le pide crear su clave. Quien ya tiene cuenta ve el club en su panel.
                if ($contact->wasRecentlyCreated) {
                    rescue(fn () => $this->invitations->invite($club, $contact), report: true);
                }
            }
        }

        return $club;
    }
}
