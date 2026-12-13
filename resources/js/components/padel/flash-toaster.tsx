import type { SharedData } from '@/types';
import { usePage } from '@inertiajs/react';
import { useEffect } from 'react';
import { Toaster, toast } from 'sonner';

/** Muestra los mensajes flash de Laravel (success / error) como toasts. */
export function FlashToaster() {
    const { flash, errors } = usePage<SharedData>().props;

    useEffect(() => {
        if (flash?.success) toast.success(flash.success);
        if (flash?.error) toast.error(flash.error);
    }, [flash]);

    useEffect(() => {
        const list = Object.values(errors ?? {});
        if (list.length > 1) toast.error(`Revisa el formulario: ${list[0]}`);
    }, [errors]);

    return <Toaster richColors position="top-center" closeButton toastOptions={{ className: 'font-sans' }} />;
}
