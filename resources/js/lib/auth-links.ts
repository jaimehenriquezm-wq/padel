import type { SharedData } from '@/types';
import { usePage } from '@inertiajs/react';

/**
 * Enlaces a «Ingresar» y «Crear cuenta» que recuerdan dónde estaba la persona (?volver=)
 * y desde qué club llegó (?club=), para devolverla ahí y dejarla como jugadora del club.
 */
export function useAuthLinks() {
    const { club } = usePage<SharedData>().props;
    const volver = typeof window !== 'undefined' ? window.location.pathname + window.location.search : undefined;
    const params = { ...(volver ? { volver } : {}), ...(club?.slug ? { club: club.slug } : {}) };
    return { login: route('login', params), register: route('register', params) };
}
