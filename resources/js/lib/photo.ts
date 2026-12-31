import type { SharedData } from '@/types';
import { useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';

const SIDE = 600;

/**
 * Achica la foto en el dispositivo antes de subirla (lado mayor de 600 px, JPG comprimido): las del celular pesan varios MB
 * y el servidor las rechazaría. Si el navegador no puede leerla, se envía tal cual y decide el servidor.
 */
export async function shrinkPhoto(file: File): Promise<File> {
    try {
        const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;
        // Fondo blanco: un PNG transparente quedaría negro en JPG.
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        image.close();
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
        return blob ? new File([blob], 'foto.jpg', { type: 'image/jpeg' }) : file;
    } catch {
        return file;
    }
}

/** Subida de la foto de perfil del usuario conectado. */
export function usePhotoUpload() {
    const { auth } = usePage<SharedData>().props;
    const form = useForm<{ photo: File | null }>({ photo: null });
    const [preparing, setPreparing] = useState(false);
    const upload = async (file: File | null | undefined) => {
        if (!file) return;
        setPreparing(true);
        const photo = await shrinkPhoto(file);
        setPreparing(false);
        form.transform(() => ({ photo }));
        form.post(route('profile.photo'), { forceFormData: true, preserveScroll: true });
    };
    return { upload, busy: preparing || form.processing, error: form.errors.photo, photo: auth.user?.photo ?? null };
}
