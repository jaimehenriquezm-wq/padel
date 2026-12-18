import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { Tournament } from '@/types';
import { Check, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

type Kind = 'registration' | 'live' | 'results';

const KINDS: [Kind, string][] = [
    ['registration', 'Inscripciones'],
    ['live', 'Se está jugando'],
    ['results', 'Resultados'],
];

function messageFor(kind: Kind, t: Tournament, url: string): string {
    const word = t.type.value === 'interclub' ? 'interclub' : t.type.value === 'americano' ? 'americano' : 'torneo';
    // Sin repetir: «el interclub Interclub El Sol» → «Interclub El Sol».
    const what = t.name.toLowerCase().includes(word) ? t.name : `el ${word} ${t.name}`;
    if (kind === 'live') {
        return `🎾 ¡Se está jugando ${what}! Vengan a ver y a apoyar 💪\nPartidos y resultados en vivo: ${url}`;
    }
    if (kind === 'results') {
        return `🏆 Terminó ${t.name}. ¡Gracias a todos por participar!\nResultados: ${url}`;
    }
    return `🎾 ${t.name} · ${t.date_range}\nInscríbete aquí: ${url}`;
}

const defaultKind = (t: Tournament): Kind => (t.status.value === 'in_progress' ? 'live' : t.status.value === 'finished' ? 'results' : 'registration');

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
    const [kind, setKind] = useState<Kind>(defaultKind(tournament));
    const [text, setText] = useState(messageFor(kind, tournament, url));
    useEffect(() => {
        if (open) {
            const k = defaultKind(tournament);
            setKind(k);
            setText(messageFor(k, tournament, url));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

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
                    <DialogTitle className="font-display text-xl">Compartir</DialogTitle>
                    <DialogDescription>
                        Envía el aviso a los grupos de WhatsApp del club o publícalo con el flyer en Instagram. Al abrir el enlace ven el evento, se
                        inscriben o siguen los resultados en vivo.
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
                <div className="flex flex-wrap gap-1.5">
                    {KINDS.map(([k, label]) => (
                        <button
                            key={k}
                            type="button"
                            onClick={() => {
                                setKind(k);
                                setText(messageFor(k, tournament, url));
                            }}
                            className={cn(
                                'rounded-full border px-3 py-1 text-xs font-semibold transition',
                                kind === k ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="Mensaje" />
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
                    «WhatsApp» abre tu WhatsApp (en el celular o WhatsApp Web en el computador) para elegir el grupo o los contactos. En Instagram,
                    pega el enlace con el sticker «Enlace» de la historia o en la biografía del club.
                </p>
            </DialogContent>
        </Dialog>
    );
}
