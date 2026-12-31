import { Button } from '@/components/ui/button';
import { usePhotoUpload } from '@/lib/photo';
import type { SharedData } from '@/types';
import { usePage } from '@inertiajs/react';
import { Camera, LoaderCircle, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Invita a poner la foto de perfil a quien no tiene (jugadores y personal). «Ahora no» la oculta en ese dispositivo. */
export function PhotoPrompt() {
    const { auth } = usePage<SharedData>().props;
    const { upload, busy, error, photo } = usePhotoUpload();
    const input = useRef<HTMLInputElement>(null);
    const key = `photo-prompt-${auth.user?.id}`;
    const [hidden, setHidden] = useState(true);
    useEffect(() => setHidden(localStorage.getItem(key) === 'no'), [key]);
    if (!auth.user || photo || hidden) return null;

    return (
        <div className="bg-card mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border p-4 shadow-xs">
            <span className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-full">
                <Camera className="size-5" />
            </span>
            <div className="min-w-48 flex-1">
                <p className="font-semibold">Agrega tu foto de perfil</p>
                <p className="text-muted-foreground text-sm">Así te reconocen en el club, en el ranking y en los torneos.</p>
                {error && <p className="text-destructive mt-1 text-sm">{error}</p>}
            </div>
            <div className="flex items-center gap-2">
                <Button type="button" size="sm" disabled={busy} onClick={() => input.current?.click()}>
                    {busy ? <LoaderCircle className="animate-spin" /> : <Camera />} Subir foto
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                        localStorage.setItem(key, 'no');
                        setHidden(true);
                    }}
                >
                    <X /> Ahora no
                </Button>
            </div>
            <input
                ref={input}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    upload(e.target.files?.[0]);
                    e.target.value = '';
                }}
            />
        </div>
    );
}
