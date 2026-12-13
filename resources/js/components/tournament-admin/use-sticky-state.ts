import { useEffect, useState } from 'react';

/** useState que sobrevive a las recargas de la página (pestañas, filtros) durante la sesión. */
export function useStickyState<T>(key: string, initial: T): [T, (v: T) => void] {
    const [value, setValue] = useState<T>(() => {
        if (typeof window === 'undefined') return initial;
        try {
            const raw = window.sessionStorage.getItem(key);
            return raw === null ? initial : (JSON.parse(raw) as T);
        } catch {
            return initial;
        }
    });
    useEffect(() => {
        try {
            window.sessionStorage.setItem(key, JSON.stringify(value));
        } catch {
            /* almacenamiento no disponible */
        }
    }, [key, value]);
    return [value, setValue];
}
