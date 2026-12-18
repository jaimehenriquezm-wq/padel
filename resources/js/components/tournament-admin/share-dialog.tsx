import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { Tournament } from '@/types';
import { Check, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { useState } from 'react';

/** Enlace para publicar el torneo (con el flyer en Instagram, WhatsApp…): ahí se ve el torneo y se inscriben. */
export function ShareDialog({
    open,
    onOpenChange,
    tournament,
    url,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    tournament: Tournament;
    url: string;
}) {
    const [copied, setCopied] = useState<'link' | 'text' | null>(null);
    const text = `🎾 ${tournament.name} · ${tournament.date_range}\nInscríbete aquí: ${url}`;

    const copy = async (value: string, what: 'link' | 'text') => {
        try {
            await navigator.clipboard.writeText(value);
        } catch {
            const ta = document.createElement('textarea');
            ta.value = value;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
        setCopied(what);
        setTimeout(() => setCopied(null), 2000);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="font-display text-xl">Compartir inscripción</DialogTitle>
                    <DialogDescription>
                        Publica este enlace junto al flyer (historias de Instagram, grupos de WhatsApp, Facebook). Al abrirlo, en el celular o el
                        computador, los jugadores ven el torneo y se inscriben con «Inscribirme».
                    </DialogDescription>
                </DialogHeader>
                {tournament.status.value === 'draft' && (
                    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                        El torneo está en borrador: nadie lo ve todavía. Abre las inscripciones desde «Editar» antes de publicar el enlace.
                    </p>
                )}
                <div className="flex gap-2">
                    <Input readOnly value={url} onFocus={(e) => e.target.select()} />
                    <Button type="button" onClick={() => copy(url, 'link')}>
                        {copied === 'link' ? <Check /> : <Copy />} {copied === 'link' ? 'Copiado' : 'Copiar'}
                    </Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                    <Button asChild className="bg-[#25D366] font-semibold text-white hover:bg-[#1ebe5a]">
                        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
                            <MessageCircle /> WhatsApp
                        </a>
                    </Button>
                    <Button type="button" variant="outline" onClick={() => copy(text, 'text')}>
                        {copied === 'text' ? <Check /> : <Copy />} {copied === 'text' ? 'Copiado' : 'Copiar mensaje'}
                    </Button>
                    <Button asChild variant="outline">
                        <a href={url} target="_blank" rel="noreferrer">
                            <ExternalLink /> Ver como jugador
                        </a>
                    </Button>
                </div>
                <p className="text-muted-foreground text-xs">
                    En Instagram, pega el enlace con el sticker «Enlace» de la historia o en la biografía del club.
                </p>
            </DialogContent>
        </Dialog>
    );
}
