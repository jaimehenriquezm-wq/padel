<?php

namespace App\Services;

use App\Enums\ClubStatus;
use App\Enums\Role;
use App\Models\Club;
use App\Models\ClubMembership;
use App\Models\OpeningHour;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Alta de un club nuevo en la plataforma, con sus valores por defecto y su primer usuario. */
class ClubSetupService
{
    public function __construct(protected RankingService $ranking) {}

    /**
     * @param  array  $data  campos de la ficha del club
     * @param  array{name:string, email:string, password?:?string, phone?:?string}|null  $owner
     */
    public function create(array $data, ?array $owner = null, Role $ownerRole = Role::Owner): Club
    {
        return DB::transaction(function () use ($data, $owner, $ownerRole) {
            $data['slug'] = Str::slug($data['slug'] ?? $data['name']);
            $data['status'] ??= ClubStatus::Trial->value;
            $club = Club::create($data);

            foreach (range(1, 7) as $wd) {
                OpeningHour::create([
                    'club_id' => $club->id,
                    'weekday' => $wd,
                    'opens_at' => $wd >= 6 ? '09:00' : '08:00',
                    'closes_at' => '23:00',
                    'closed' => false,
                ]);
            }
            $this->ranking->ensureDefaultRules($club);
            app(ProfileService::class)->ensureSystemProfiles($club);

            if ($owner) {
                $user = User::firstOrCreate(['email' => $owner['email']], [
                    'name' => $owner['name'],
                    'phone' => $owner['phone'] ?? null,
                    'password' => $owner['password'] ?? Str::random(24),
                ]);
                $this->addMember($club, $user, [$ownerRole->value]);
                $club->update(['admin_email' => $club->admin_email ?? $user->email]);
            }

            return $club;
        });
    }

    /** Agrega (o actualiza) un usuario en el club con sus roles. */
    public function addMember(Club $club, User $user, array $roles, array $extra = []): ClubMembership
    {
        $membership = ClubMembership::firstOrNew(['club_id' => $club->id, 'user_id' => $user->id]);
        $membership->fill($extra);
        $membership->roles = array_values(array_unique(array_merge($membership->roles ?? [], $roles)));
        $membership->active = $membership->active ?? true;
        $membership->save();
        $user->forgetMembershipCache();

        return $membership;
    }
}
