import { ClubLogo } from '@/components/padel/club-logo';
import { EmptyState } from '@/components/padel/empty-state';
import { Field } from '@/components/padel/field';
import { PageHeader } from '@/components/padel/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import AdminLayout from '@/layouts/admin-layout';
import type { SharedData } from '@/types';
import { useForm, usePage } from '@inertiajs/react';
import { ExternalLink, Handshake, Loader2, Plus, SquareStack, Trophy } from 'lucide-react';
import { useState } from 'react';

type Partner = {
    id: number;
    name: string;
    slug: string;
    city: string | null;
    logo: string | null;
    color: string | null;
    courts: number;
    tournaments: number;
    active_tournaments: number;
    admin_url: string;
    public_url: string;
};

interface Props {
    partners: Partner[];
    domain: string | null;
}

/** Slug para el subdominio: minúsculas sin tildes, números y guiones. */
function slugify(v: string) {
    return v
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/^club\s+(de\s+)?(padel\s+)?/, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
}

export default function PartnerClubsIndex({ partners, domain }: Props) {
    const { club } = usePage<SharedData>().props;
    const [open, setOpen] = useState(false);

    return (
        <AdminLayout title="Clubes externos">
            <PageHeader
                eyebrow="Club"
                title="Clubes externos"
                description={`Organiza campeonatos en clubes que no usan Padelea. Cada club tiene su propia página de torneos, y ${club?.name ?? 'tu club'} los gestiona desde aquí.`}
                actions={
                    <Button onClick={() => setOpen(true)}>
                        <Plus /> Agregar club externo
                    </Button>
                }
            />

            <div className="bg-muted/40 text-muted-foreground mt-6 rounded-2xl border p-4 text-sm">
                <strong className="text-foreground">Cómo funciona:</strong> al agregar un club quedas como su dueño. Para gestionar sus torneos,
                cámbiate de club con el selector de arriba a la izquierda o con «Gestionar torneos». Las inscripciones se registran a mano (efectivo o
                transferencia), igual que en tus torneos. El club externo no tiene reservas, caja ni productos.
            </div>

            {partners.length === 0 ? (
                <EmptyState
                    icon={Handshake}
                    title="Aún no hay clubes externos"
                    description="Agrega el primer club donde vas a organizar un campeonato."
                    className="mt-6"
                    action={
                        <Button onClick={() => setOpen(true)}>
                            <Plus /> Agregar club externo
                        </Button>
                    }
                />
            ) : (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {partners.map((p) => (
                        <div key={p.id} className="bg-card flex flex-col rounded-2xl border p-5" data-partner={p.slug}>
                            <div className="flex items-center gap-3">
                                <ClubLogo name={p.name} logo={p.logo} color={p.color} className="size-11" />
                                <div className="min-w-0">
                                    <div className="font-display truncate text-lg font-bold">{p.name}</div>
                                    <div className="text-muted-foreground truncate font-mono text-xs">{domain ? `${p.slug}.${domain}` : p.slug}</div>
                                </div>
                            </div>
                            <div className="text-muted-foreground mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                                {p.city && <span>{p.city}</span>}
                                <span className="flex items-center gap-1">
                                    <SquareStack className="size-3.5" /> {p.courts} {p.courts === 1 ? 'cancha' : 'canchas'}
                                </span>
                                <span className="flex items-center gap-1">
                                    <Trophy className="size-3.5" /> {p.tournaments} {p.tournaments === 1 ? 'torneo' : 'torneos'}
                                    {p.active_tournaments > 0 && ` · ${p.active_tournaments} activo${p.active_tournaments === 1 ? '' : 's'}`}
                                </span>
                            </div>
                            <div className="mt-auto flex gap-2 pt-5">
                                <Button asChild className="flex-1">
                                    <a href={p.admin_url}>
                                        <Trophy /> Gestionar torneos
                                    </a>
                                </Button>
                                <Button asChild variant="outline" size="icon" title="Ver su página pública">
                                    <a href={p.public_url} target="_blank" rel="noreferrer">
                                        <ExternalLink />
                                    </a>
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <NewPartnerDialog open={open} onClose={() => setOpen(false)} domain={domain} />
        </AdminLayout>
    );
}

function NewPartnerDialog({ open, onClose, domain }: { open: boolean; onClose: () => void; domain: string | null }) {
    const [slugTouched, setSlugTouched] = useState(false);
    const form = useForm({
        name: '',
        slug: '',
        city: '',
        commune: '',
        address: '',
        phone: '',
        courts: 2 as number | '',
        contact_name: '',
        contact_email: '',
    });
    const { data, setData, errors, processing } = form;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post(route('admin.partner-clubs.store'), {
            preserveScroll: true,
            onSuccess: (page) => {
                if (!(page.props as unknown as SharedData).flash?.error) {
                    form.reset();
                    setSlugTouched(false);
                    onClose();
                }
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Agregar club externo</DialogTitle>
                    <DialogDescription>Un club donde vas a organizar campeonatos. Tendrá su propia página de torneos en Padelea.</DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="grid gap-4" id="partner-form">
                    <Field label="Nombre del club" htmlFor="pc-name" error={errors.name}>
                        <Input
                            id="pc-name"
                            value={data.name}
                            autoFocus
                            placeholder="Ej.: Club de Pádel Los Andes"
                            onChange={(e) => {
                                setData((d) => ({ ...d, name: e.target.value, slug: slugTouched ? d.slug : slugify(e.target.value) }));
                            }}
                        />
                    </Field>
                    <Field
                        label="Dirección web"
                        htmlFor="pc-slug"
                        error={errors.slug}
                        hint={domain && data.slug ? `Su página: ${data.slug}.${domain}` : 'Solo minúsculas, números y guiones.'}
                    >
                        <Input
                            id="pc-slug"
                            value={data.slug}
                            onChange={(e) => {
                                setSlugTouched(true);
                                setData('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                            }}
                        />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Ciudad" htmlFor="pc-city" error={errors.city}>
                            <Input id="pc-city" value={data.city} onChange={(e) => setData('city', e.target.value)} />
                        </Field>
                        <Field label="Canchas" htmlFor="pc-courts" error={errors.courts} hint="Para programar los partidos.">
                            <Input
                                id="pc-courts"
                                type="number"
                                min={1}
                                max={30}
                                value={data.courts}
                                onChange={(e) => setData('courts', e.target.value === '' ? '' : Number(e.target.value))}
                            />
                        </Field>
                        <Field label="Dirección" htmlFor="pc-address" error={errors.address} className="sm:col-span-2">
                            <Input id="pc-address" value={data.address} onChange={(e) => setData('address', e.target.value)} />
                        </Field>
                        <Field label="Teléfono del club" htmlFor="pc-phone" error={errors.phone}>
                            <Input id="pc-phone" value={data.phone} onChange={(e) => setData('phone', e.target.value)} placeholder="+56 9 …" />
                        </Field>
                    </div>
                    <div className="rounded-xl border p-3">
                        <div className="text-sm font-semibold">Contacto del club (opcional)</div>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                            Entra como encargado para ayudar con inscripciones y resultados. Si no tiene cuenta, le llega un correo para crear su
                            clave.
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <Field label="Nombre" htmlFor="pc-cname" error={errors.contact_name}>
                                <Input id="pc-cname" value={data.contact_name} onChange={(e) => setData('contact_name', e.target.value)} />
                            </Field>
                            <Field label="Correo" htmlFor="pc-cemail" error={errors.contact_email}>
                                <Input
                                    id="pc-cemail"
                                    type="email"
                                    value={data.contact_email}
                                    onChange={(e) => setData('contact_email', e.target.value)}
                                />
                            </Field>
                        </div>
                    </div>
                </form>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="partner-form" disabled={processing || !data.name || !data.slug}>
                        {processing && <Loader2 className="animate-spin" />} Agregar club
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
