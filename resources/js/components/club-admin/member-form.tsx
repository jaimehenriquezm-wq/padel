import { CategorySelect } from '@/components/padel/category-select';
import { Field, NativeSelect } from '@/components/padel/field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { Check, Star } from 'lucide-react';

/** Colores de cada rol (espejo de App\Enums\Role::getColor). */
export const ROLE_TONES: Record<string, string> = {
    dueno: 'success',
    admin: 'danger',
    recepcion: 'warning',
    organizador: 'info',
    profesor: 'primary',
    jugador: 'gray',
};

export const SIDES: Record<string, string> = { drive: 'Drive', reves: 'Revés', ambos: 'Ambos' };
export const GENDERS: Record<string, string> = { male: 'Masculino', female: 'Femenino' };

export interface MemberFormData {
    name: string;
    email: string;
    phone: string;
    rut: string;
    gender: string;
    birthdate: string;
    roles: string[];
    category: string;
    side: string;
    is_member: boolean;
    member_until: string;
    notes: string;
    [key: string]: string | string[] | boolean;
}

export const emptyMember: MemberFormData = {
    name: '',
    email: '',
    phone: '',
    rut: '',
    gender: '',
    birthdate: '',
    roles: ['jugador'],
    category: '',
    side: '',
    is_member: false,
    member_until: '',
    notes: '',
};

/** Campos de la ficha de un jugador: se usan al crear y al editar. */
export function MemberFields({
    data,
    setData,
    errors,
    roles,
    canManageRoles,
    assignable = [],
    readOnly = false,
    contactLock = null,
    emailLocked = false,
}: {
    data: MemberFormData;
    setData: <K extends keyof MemberFormData>(key: K, value: MemberFormData[K]) => void;
    errors: Partial<Record<string, string>>;
    roles: Record<string, string>;
    canManageRoles: boolean;
    /** Perfiles de personal que quien edita puede asignar o quitar. */
    assignable?: string[];
    /** Solo se pueden cambiar los perfiles (sin permiso para editar la ficha). */
    readOnly?: boolean;
    /** Por qué los datos personales no se pueden editar (la persona administra su propia cuenta). */
    contactLock?: string | null;
    /** El correo es su acceso: ya usa su cuenta, así que no se cambia desde el club. */
    emailLocked?: boolean;
}) {
    const toggleRole = (r: string) => {
        const next = data.roles.includes(r) ? data.roles.filter((x) => x !== r) : [...data.roles, r];
        setData('roles', next.length ? next : ['jugador']);
    };

    const functional = Object.entries(roles).filter(([v]) => FUNCTIONAL.includes(v));
    const staff = Object.entries(roles).filter(([v]) => !FUNCTIONAL.includes(v) && v !== 'superadmin');

    return (
        <div className="grid gap-5">
            <fieldset disabled={readOnly} className="contents">
                {contactLock && !readOnly && <p className="bg-muted/50 text-muted-foreground rounded-lg px-3 py-2 text-xs">{contactLock}</p>}
                <fieldset disabled={readOnly || !!contactLock} className="contents">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Nombre completo" error={errors.name} className="sm:col-span-2">
                            <Input value={data.name} onChange={(e) => setData('name', e.target.value)} placeholder="Ej.: Camila Rojas" autoFocus />
                        </Field>
                        <Field label="Teléfono" error={errors.phone}>
                            <Input
                                value={data.phone}
                                onChange={(e) => setData('phone', e.target.value)}
                                placeholder="+56 9 1234 5678"
                                inputMode="tel"
                            />
                        </Field>
                        <Field
                            label="Correo"
                            error={errors.email}
                            hint={emailLocked && !contactLock ? 'Ya usa su cuenta con este correo; solo la persona puede cambiarlo.' : undefined}
                        >
                            <Input
                                type="email"
                                value={data.email}
                                onChange={(e) => setData('email', e.target.value)}
                                placeholder="nombre@correo.cl"
                                disabled={emailLocked}
                            />
                        </Field>
                        <Field label="RUT" error={errors.rut}>
                            <Input value={data.rut} onChange={(e) => setData('rut', e.target.value)} placeholder="12.345.678-9" />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Género" error={errors.gender}>
                                <NativeSelect value={data.gender} onChange={(e) => setData('gender', e.target.value)}>
                                    <option value="">—</option>
                                    {Object.entries(GENDERS).map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </NativeSelect>
                            </Field>
                            <Field label="Nacimiento" error={errors.birthdate}>
                                <Input type="date" value={data.birthdate} onChange={(e) => setData('birthdate', e.target.value)} />
                            </Field>
                        </div>
                    </div>
                </fieldset>

                <div className="bg-muted/30 grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
                    <Field label="Categoría" error={errors.category} hint="Las categorías se configuran en Datos del club → Torneos y ranking.">
                        <CategorySelect
                            value={data.category}
                            onChange={(v) => setData('category', v)}
                            emptyLabel="Sin categoría"
                            gender={data.gender === 'male' || data.gender === 'female' ? data.gender : null}
                        />
                    </Field>
                    <Field label="Lado de juego" error={errors.side}>
                        <div className="bg-background grid grid-cols-3 gap-1 rounded-md border p-1">
                            {Object.entries(SIDES).map(([v, l]) => (
                                <button
                                    type="button"
                                    key={v}
                                    onClick={() => setData('side', data.side === v ? '' : v)}
                                    className={cn(
                                        'h-8 rounded text-sm font-medium transition',
                                        data.side === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                                    )}
                                >
                                    {l}
                                </button>
                            ))}
                        </div>
                    </Field>
                    <label className="bg-background flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 sm:col-span-2">
                        <span className="flex items-center gap-2 text-sm font-medium">
                            <Star className={cn('size-4', data.is_member ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')} />
                            Socio del club
                            <span className="text-muted-foreground hidden text-xs font-normal sm:inline">
                                · reserva con más anticipación y paga tarifa de socio
                            </span>
                        </span>
                        <Switch checked={data.is_member} onCheckedChange={(v) => setData('is_member', v)} />
                    </label>
                    {data.is_member && (
                        <Field label="Socio hasta" error={errors.member_until} hint="Déjalo vacío si no vence." className="sm:col-span-2">
                            <Input type="date" value={data.member_until} onChange={(e) => setData('member_until', e.target.value)} />
                        </Field>
                    )}
                </div>
            </fieldset>
            <Field label="En la cancha" error={errors.roles} hint="Jugador y profesor no dan acceso al panel del club.">
                <div className="flex flex-wrap gap-2">
                    {functional.map(([v, l]) => (
                        <RoleChip key={v} label={l} on={data.roles.includes(v)} disabled={readOnly} onClick={() => toggleRole(v)} />
                    ))}
                </div>
            </Field>
            <Field
                label="Perfil de personal"
                hint={
                    canManageRoles
                        ? 'Define a qué partes del panel entra. Los permisos de cada perfil se configuran en «Perfiles y permisos».'
                        : 'Tu perfil no permite asignar perfiles de personal.'
                }
            >
                <div className="flex flex-wrap gap-2">
                    {staff.map(([v, l]) => (
                        <RoleChip
                            key={v}
                            label={l}
                            on={data.roles.includes(v)}
                            disabled={!canManageRoles || !assignable.includes(v)}
                            title={canManageRoles && !assignable.includes(v) ? 'Este perfil tiene permisos que tú no tienes' : undefined}
                            onClick={() => toggleRole(v)}
                        />
                    ))}
                </div>
            </Field>

            <fieldset disabled={readOnly} className="contents">
                <Field label="Notas internas" error={errors.notes}>
                    <Textarea
                        value={data.notes}
                        onChange={(e) => setData('notes', e.target.value)}
                        rows={2}
                        placeholder="Solo las ve el personal del club"
                    />
                </Field>
            </fieldset>
        </div>
    );
}

const FUNCTIONAL = ['jugador', 'profesor'];

function RoleChip({ label, on, disabled, title, onClick }: { label: string; on: boolean; disabled?: boolean; title?: string; onClick: () => void }) {
    return (
        <button
            type="button"
            disabled={disabled}
            title={title}
            onClick={onClick}
            className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
                on
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground',
            )}
        >
            {on && <Check className="size-3.5" />}
            {label}
        </button>
    );
}
