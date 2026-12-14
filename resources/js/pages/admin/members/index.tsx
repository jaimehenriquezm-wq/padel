import { Avatar, Pagination } from '@/components/club-admin/common';
import { emptyMember, MemberFields, type MemberFormData, ROLE_TONES } from '@/components/club-admin/member-form';
import { EmptyState } from '@/components/padel/empty-state';
import { EnumBadge } from '@/components/padel/enum-badge';
import { PageHeader } from '@/components/padel/page-header';
import { StatCard } from '@/components/padel/stat-card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import AdminLayout from '@/layouts/admin-layout';
import { num } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Paginated, UserBrief } from '@/types';
import { Link, router, useForm } from '@inertiajs/react';
import { ChevronRight, GraduationCap, Search, ShieldAlert, Star, UserPlus, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type MemberRow = UserBrief & {
    roles: string[];
    category: string | null;
    side: string | null;
    is_member: boolean;
    active: boolean;
    sanctioned: boolean;
    since: string | null;
};

interface Props {
    members: Paginated<MemberRow>;
    filters: { rol?: string; socios?: string; buscar?: string };
    roles: Record<string, string>;
    can_manage_roles: boolean;
    assignable: string[];
    counts: { total: number; members: number; coaches: number; sanctioned: number };
}

export default function MembersIndex({ members, filters, roles, can_manage_roles, assignable, counts }: Props) {
    const [search, setSearch] = useState(filters.buscar ?? '');
    const [creating, setCreating] = useState(false);
    const first = useRef(true);

    const apply = (patch: Record<string, string | undefined>) => {
        const next = { ...filters, buscar: search || undefined, ...patch };
        const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && v !== '' && v !== '0'));
        router.get(route('admin.members.index'), clean, { preserveState: true, preserveScroll: true, replace: true });
    };

    useEffect(() => {
        if (first.current) {
            first.current = false;
            return;
        }
        const t = window.setTimeout(() => apply({ buscar: search || undefined }), 300);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const soloSocios = filters.socios === '1' || filters.socios === 'true';

    return (
        <AdminLayout title="Jugadores">
            <PageHeader
                eyebrow="Comunidad"
                title="Jugadores"
                description="Jugadores, socios, profesores y personal del club."
                actions={
                    <Button onClick={() => setCreating(true)}>
                        <UserPlus /> Nuevo jugador
                    </Button>
                }
            />

            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Registrados" value={num(counts.total)} icon={Users} />
                <StatCard label="Socios" value={num(counts.members)} icon={Star} tone="warning" />
                <StatCard label="Profesores" value={num(counts.coaches)} icon={GraduationCap} tone="ball" />
                <StatCard label="Sancionados" value={num(counts.sanctioned)} icon={ShieldAlert} tone={counts.sanctioned ? 'danger' : 'muted'} />
            </div>

            {/* Filtros */}
            <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative flex-1">
                    <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar por nombre, teléfono, RUT o correo"
                        className="border-input bg-background focus-visible:ring-ring flex h-10 w-full rounded-xl border py-2 pr-9 pl-9 text-sm shadow-xs focus-visible:ring-2 focus-visible:outline-none"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2"
                            aria-label="Limpiar"
                        >
                            <X className="size-4" />
                        </button>
                    )}
                </div>
                <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:px-0">
                    <Chip active={!filters.rol} onClick={() => apply({ rol: undefined })}>
                        Todos
                    </Chip>
                    {Object.entries(roles)
                        .filter(([v]) => v !== 'superadmin')
                        .map(([v, l]) => (
                            <Chip key={v} active={filters.rol === v} onClick={() => apply({ rol: filters.rol === v ? undefined : v })}>
                                {l.split(' / ')[0]}
                            </Chip>
                        ))}
                    <Chip active={soloSocios} onClick={() => apply({ socios: soloSocios ? undefined : '1' })}>
                        <Star className={cn('size-3.5', soloSocios ? 'fill-current' : '')} /> Solo socios
                    </Chip>
                </div>
            </div>

            {/* Listado */}
            <div className="bg-card mt-4 overflow-hidden rounded-2xl border">
                {members.data.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title="No encontramos jugadores"
                        description="Prueba con otro filtro o registra un jugador nuevo."
                        className="m-5"
                    />
                ) : (
                    <>
                        <div className="bg-muted/40 text-muted-foreground hidden grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_90px_minmax(0,1.2fr)] gap-4 border-b px-5 py-2.5 text-[11px] font-semibold tracking-wide uppercase md:grid">
                            <span>Jugador</span>
                            <span>Roles</span>
                            <span>Categoría</span>
                            <span className="text-right">Estado</span>
                        </div>
                        <ul className="divide-y">
                            {members.data.map((m) => (
                                <li key={m.id}>
                                    <Link
                                        href={route('admin.members.show', m.id)}
                                        className={cn(
                                            'hover:bg-muted/50 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition sm:px-5 md:grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_90px_minmax(0,1.2fr)]',
                                            !m.active && 'opacity-60',
                                        )}
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            <Avatar id={m.id} name={m.name} />
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 truncate font-semibold">
                                                    <span className="truncate">{m.name}</span>
                                                    {m.is_member && (
                                                        <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Socio" />
                                                    )}
                                                </div>
                                                <div className="text-muted-foreground truncate text-xs">
                                                    {[m.phone, m.email].filter(Boolean).join(' · ') || 'Sin contacto'}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="col-span-2 row-start-2 flex flex-wrap gap-1 pl-[52px] md:col-span-1 md:row-start-auto md:pl-0">
                                            {m.roles.map((r) => (
                                                <EnumBadge key={r} tone={ROLE_TONES[r]}>
                                                    {(roles[r] ?? r).split(' / ')[0]}
                                                </EnumBadge>
                                            ))}
                                        </div>
                                        <div className="hidden md:block">
                                            {m.category ? (
                                                <span className="bg-court font-display rounded-md px-2 py-0.5 text-xs font-bold text-white">
                                                    {m.category}
                                                </span>
                                            ) : (
                                                <span className="text-muted-foreground">—</span>
                                            )}
                                        </div>
                                        <div className="col-start-2 row-start-1 flex items-center justify-end gap-1.5 md:col-start-auto md:row-start-auto">
                                            {m.category && (
                                                <span className="bg-court font-display rounded-md px-2 py-0.5 text-xs font-bold text-white md:hidden">
                                                    {m.category}
                                                </span>
                                            )}
                                            {m.sanctioned && (
                                                <EnumBadge tone="danger">
                                                    <ShieldAlert className="size-3" /> Sancionado
                                                </EnumBadge>
                                            )}
                                            {!m.active && <EnumBadge tone="gray">Inactivo</EnumBadge>}
                                            <ChevronRight className="text-muted-foreground hidden size-4 md:block" />
                                        </div>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>

            <Pagination page={members} />

            <NewMemberDialog open={creating} onOpenChange={setCreating} roles={roles} canManageRoles={can_manage_roles} assignable={assignable} />
        </AdminLayout>
    );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition',
                active
                    ? 'border-court bg-court dark:border-primary dark:bg-primary text-white'
                    : 'bg-background text-muted-foreground hover:text-foreground',
            )}
        >
            {children}
        </button>
    );
}

function NewMemberDialog({
    open,
    onOpenChange,
    roles,
    canManageRoles,
    assignable,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    roles: Record<string, string>;
    canManageRoles: boolean;
    assignable: string[];
}) {
    const form = useForm<MemberFormData>({ ...emptyMember });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((d) => ({ ...d, member_until: d.is_member ? d.member_until : '' }));
        form.post(route('admin.members.store'), {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                <form onSubmit={submit} className="grid gap-5">
                    <DialogHeader>
                        <DialogTitle>Nuevo jugador</DialogTitle>
                        <DialogDescription>Si el correo o el RUT ya existen en Padelea, lo sumamos al club con su cuenta actual.</DialogDescription>
                    </DialogHeader>
                    <MemberFields data={form.data} setData={form.setData} errors={form.errors} roles={roles} canManageRoles={canManageRoles} assignable={assignable} />
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            <UserPlus /> Registrar jugador
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
