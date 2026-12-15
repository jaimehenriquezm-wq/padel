import { Avatar } from '@/components/club-admin/common';
import { ConfirmAction } from '@/components/padel/confirm-action';
import { Field } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import AdminLayout from '@/layouts/admin-layout';
import { cn } from '@/lib/utils';
import { Link, useForm } from '@inertiajs/react';
import { AlertTriangle, Copy, KeyRound, Lock, Plus, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';

type Perm = { value: string; label: string; sensitive: boolean; requires: string[] };
type Group = { group: string; permissions: Perm[] };
type Profile = {
    id: number;
    key: string;
    name: string;
    description: string | null;
    permissions: string[];
    is_system: boolean;
    is_locked: boolean;
    members: { id: number; name: string }[];
};

type Props = { profiles: Profile[]; catalog: Group[]; mine: string[] };

/** Borrador de un perfil nuevo (o copia de uno existente). */
type Draft = { from?: Profile };

export default function Profiles({ profiles, catalog, mine }: Props) {
    const [selected, setSelected] = useState<number | null>(profiles.find((p) => !p.is_locked)?.id ?? profiles[0]?.id ?? null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const total = catalog.reduce((s, g) => s + g.permissions.length, 0);
    const current = profiles.find((p) => p.id === selected) ?? null;

    const pick = (id: number) => {
        setDraft(null);
        setSelected(id);
    };

    return (
        <AdminLayout title="Perfiles y permisos">
            <PageHeader
                title="Perfiles y permisos"
                description="Cada persona del equipo tiene uno o más perfiles. El perfil define a qué partes del panel entra y qué puede hacer."
                actions={
                    <Button onClick={() => setDraft({})}>
                        <Plus /> Nuevo perfil
                    </Button>
                }
            />

            <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
                <aside className="space-y-2">
                    {profiles.map((p) => {
                        const active = !draft && p.id === selected;
                        const count = p.is_locked ? total : p.permissions.length;
                        return (
                            <button
                                key={p.id}
                                type="button"
                                onClick={() => pick(p.id)}
                                className={cn(
                                    'bg-card w-full rounded-2xl border p-4 text-left transition',
                                    active ? 'border-primary ring-primary/20 ring-2' : 'hover:border-primary/40',
                                )}
                            >
                                <div className="flex items-center gap-2">
                                    {p.is_locked ? (
                                        <Lock className="text-muted-foreground size-4" />
                                    ) : (
                                        <KeyRound className="text-muted-foreground size-4" />
                                    )}
                                    <span className="font-semibold">{p.name}</span>
                                    {p.is_system && (
                                        <span className="bg-muted text-muted-foreground ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase">
                                            Base
                                        </span>
                                    )}
                                </div>
                                {p.description && <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">{p.description}</p>}
                                <div className="text-muted-foreground mt-3 flex items-center gap-3 text-xs">
                                    <span className="tabular">
                                        {count} de {total} permisos
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                        <Users className="size-3.5" /> {p.members.length}
                                    </span>
                                </div>
                                <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full">
                                    <div className="bg-primary/70 h-full rounded-full" style={{ width: `${(count / total) * 100}%` }} />
                                </div>
                            </button>
                        );
                    })}
                </aside>

                {draft ? (
                    <ProfileEditor
                        key={`new-${draft.from?.id ?? 0}`}
                        catalog={catalog}
                        mine={mine}
                        initial={{
                            name: draft.from ? `${draft.from.name} (copia)` : '',
                            description: draft.from?.description ?? '',
                            permissions: draft.from ? draft.from.permissions.filter((p) => mine.includes(p)) : [],
                        }}
                        onCancel={() => setDraft(null)}
                        onSaved={(list) => {
                            setDraft(null);
                            // El recién creado es el de id más alto.
                            setSelected(Math.max(...list.map((p) => p.id)));
                        }}
                    />
                ) : current ? (
                    <ProfileEditor
                        key={current.id}
                        profile={current}
                        catalog={catalog}
                        mine={mine}
                        initial={{ name: current.name, description: current.description ?? '', permissions: current.permissions }}
                        onDuplicate={() => setDraft({ from: current })}
                    />
                ) : null}
            </div>
        </AdminLayout>
    );
}

function ProfileEditor({
    profile,
    catalog,
    mine,
    initial,
    onDuplicate,
    onCancel,
    onSaved,
}: {
    profile?: Profile;
    catalog: Group[];
    mine: string[];
    initial: { name: string; description: string; permissions: string[] };
    onDuplicate?: () => void;
    onCancel?: () => void;
    onSaved?: (profiles: Profile[]) => void;
}) {
    const form = useForm(initial);
    const locked = profile?.is_locked ?? false;
    const all = useMemo(() => catalog.flatMap((g) => g.permissions), [catalog]);
    const has = (v: string) => form.data.permissions.includes(v);

    // Al activar uno se activan los que necesita; al quitar uno se quitan los que dependen de él.
    const toggle = (perm: Perm, on: boolean) => {
        const set = new Set(form.data.permissions);
        if (on) {
            const add = (v: string) => {
                set.add(v);
                all.find((p) => p.value === v)?.requires.forEach(add);
            };
            add(perm.value);
        } else {
            const remove = (v: string) => {
                set.delete(v);
                all.filter((p) => p.requires.includes(v) && set.has(p.value)).forEach((p) => remove(p.value));
            };
            remove(perm.value);
        }
        form.setData('permissions', [...set]);
    };

    const toggleGroup = (g: Group, on: boolean) => {
        const set = new Set(form.data.permissions);
        g.permissions
            .filter((p) => mine.includes(p.value))
            .forEach((p) => {
                if (on) {
                    set.add(p.value);
                    p.requires.forEach((r) => set.add(r));
                } else {
                    set.delete(p.value);
                }
            });
        if (!on) all.filter((p) => p.requires.some((r) => !set.has(r))).forEach((p) => set.delete(p.value));
        form.setData('permissions', [...set]);
    };

    const save = (e: React.FormEvent) => {
        e.preventDefault();
        const opts = { preserveScroll: true, onSuccess: (page: { props: unknown }) => onSaved?.((page.props as Props).profiles) };
        if (profile) form.put(route('admin.profiles.update', profile.id), opts);
        else form.post(route('admin.profiles.store'), opts);
    };

    const sensitiveOn = all.filter((p) => p.sensitive && has(p.value)).length;

    return (
        <form onSubmit={save} className="bg-card min-w-0 rounded-2xl border">
            <div className="border-b p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                            {profile ? 'Editar perfil' : 'Nuevo perfil'}
                        </div>
                        <h2 className="font-display text-xl font-bold">{form.data.name || 'Sin nombre'}</h2>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {onDuplicate && (
                            <Button type="button" variant="outline" size="sm" onClick={onDuplicate}>
                                <Copy /> Duplicar
                            </Button>
                        )}
                        {profile && !profile.is_system && (
                            <ConfirmAction
                                variant="outline"
                                size="sm"
                                method="delete"
                                destructive
                                href={route('admin.profiles.destroy', profile.id)}
                                title={`¿Eliminar el perfil «${profile.name}»?`}
                                description={
                                    profile.members.length
                                        ? 'Primero quita este perfil a las personas que lo tienen.'
                                        : 'Se elimina de forma definitiva. Queda registrado en la auditoría.'
                                }
                                confirmLabel="Eliminar"
                                disabled={profile.members.length > 0}
                            >
                                <Trash2 /> Eliminar
                            </ConfirmAction>
                        )}
                    </div>
                </div>

                {locked ? (
                    <div className="mt-4 flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                        <p>
                            El perfil Dueño tiene todos los permisos y no se puede modificar. Así el club nunca queda sin alguien que pueda
                            administrarlo.
                        </p>
                    </div>
                ) : (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <Field label="Nombre" error={form.errors.name}>
                            <Input
                                value={form.data.name}
                                onChange={(e) => form.setData('name', e.target.value)}
                                placeholder="Ej.: Recepción fin de semana"
                                maxLength={60}
                                autoFocus={!profile}
                            />
                        </Field>
                        <Field label="Descripción" error={form.errors.description}>
                            <Input
                                value={form.data.description}
                                onChange={(e) => form.setData('description', e.target.value)}
                                placeholder="Para qué sirve este perfil"
                                maxLength={255}
                            />
                        </Field>
                    </div>
                )}

                {profile && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-muted-foreground">Lo tienen:</span>
                        {profile.members.length === 0 ? (
                            <span className="text-muted-foreground italic">nadie todavía</span>
                        ) : (
                            profile.members.map((m) => (
                                <Link
                                    key={m.id}
                                    href={route('admin.members.show', m.id)}
                                    className="hover:border-primary/50 inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-0.5 text-xs font-medium"
                                >
                                    <Avatar id={m.id} name={m.name} className="size-5 text-[9px]" />
                                    {m.name}
                                </Link>
                            ))
                        )}
                    </div>
                )}
            </div>

            <div className="divide-y">
                {catalog.map((g) => {
                    const grantable = g.permissions.filter((p) => mine.includes(p.value));
                    const allOn = grantable.length > 0 && grantable.every((p) => has(p.value));
                    return (
                        <section key={g.group} className="p-5">
                            <div className="mb-3 flex items-center justify-between gap-3">
                                <h3 className="text-sm font-semibold">{g.group}</h3>
                                {!locked && grantable.length > 1 && (
                                    <button
                                        type="button"
                                        className="text-primary text-xs font-semibold hover:underline"
                                        onClick={() => toggleGroup(g, !allOn)}
                                    >
                                        {allOn ? 'Quitar todos' : 'Marcar todos'}
                                    </button>
                                )}
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {g.permissions.map((p) => {
                                    const on = has(p.value);
                                    const notMine = !mine.includes(p.value);
                                    return (
                                        <label
                                            key={p.value}
                                            className={cn(
                                                'flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition',
                                                on ? 'border-primary/40 bg-primary/5' : 'bg-background',
                                                (locked || notMine) && 'cursor-not-allowed opacity-60',
                                            )}
                                            title={notMine && !locked ? 'No puedes dar un permiso que tu perfil no tiene' : undefined}
                                        >
                                            <span className="min-w-0 text-sm">
                                                <span className="font-medium">{p.label}</span>
                                                {p.sensitive && (
                                                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                                        <AlertTriangle className="size-3" /> Sensible
                                                    </span>
                                                )}
                                            </span>
                                            <Switch checked={on} disabled={locked || notMine} onCheckedChange={(v) => toggle(p, v)} />
                                        </label>
                                    );
                                })}
                            </div>
                        </section>
                    );
                })}
            </div>

            {!locked && (
                <div className="bg-card/95 sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t p-4 backdrop-blur">
                    <div className="text-muted-foreground text-sm">
                        <span className="tabular text-foreground font-semibold">{form.data.permissions.length}</span> permisos
                        {sensitiveOn > 0 && (
                            <span className="ml-2 text-amber-700 dark:text-amber-400">
                                · {sensitiveOn} {sensitiveOn === 1 ? 'sensible' : 'sensibles'}
                            </span>
                        )}
                        {form.errors.permissions && <span className="text-destructive ml-2">{form.errors.permissions}</span>}
                    </div>
                    <div className="flex gap-2">
                        {onCancel && (
                            <Button type="button" variant="ghost" onClick={onCancel}>
                                Cancelar
                            </Button>
                        )}
                        <Button type="submit" disabled={form.processing || !form.data.name.trim() || (!!profile && !form.isDirty)}>
                            <Save /> {profile ? 'Guardar cambios' : 'Crear perfil'}
                        </Button>
                    </div>
                </div>
            )}
        </form>
    );
}
