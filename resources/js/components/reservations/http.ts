import { addDaysIso, toMinutes } from '@/lib/format';
import type { SharedData } from '@/types';
import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';

/** Token CSRF desde la cookie XSRF-TOKEN (Laravel acepta el encabezado X-XSRF-TOKEN). */
export function xsrfToken(): string {
    const m = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
}

export async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? 'No se pudo cargar la información.');
    return res.json();
}

export async function postJson<T>(url: string, data: unknown): Promise<T> {
    const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-XSRF-TOKEN': xsrfToken(),
        },
        body: JSON.stringify(data),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
        const first = body?.errors ? (Object.values(body.errors)[0] as string[])[0] : null;
        throw new Error(first ?? body?.message ?? 'No se pudo guardar.');
    }
    return body as T;
}

/**
 * Envía una acción Inertia (POST/PUT/DELETE) conservando estado y scroll.
 * `onDone` solo corre si el servidor no devolvió un flash de error (regla de negocio).
 */
export function sendAction(
    method: 'post' | 'put' | 'delete',
    url: string,
    data: Record<string, unknown> = {},
    opts: { onDone?: () => void; onFinish?: () => void } = {},
) {
    router.visit(url, {
        method,
        data: data as never,
        preserveScroll: true,
        preserveState: true,
        onSuccess: (page: Page) => {
            if (!(page.props as unknown as SharedData).flash?.error) opts.onDone?.();
        },
        onFinish: () => opts.onFinish?.(),
    });
}

/** "2026-12-13" + "18:30" → "2026-12-13 18:30" (hora local del club). */
export function dateTime(date: string, time: string) {
    return `${date} ${time}`;
}

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** 1 = lunes … 7 = domingo, como Carbon::dayOfWeekIso. */
export function isoWeekday(iso: string) {
    const d = new Date(iso + 'T12:00:00').getDay();
    return ((d + 6) % 7) + 1;
}

/**
 * Fecha real de un horario de la grilla. En clubes que cierran después de medianoche, los horarios que vienen
 * después del 23:30 en la lista (00:00, 00:30…) son del día siguiente.
 */
export function dateForTime(date: string, times: string[], time: string, fallback?: string) {
    const idx = times.indexOf(time);
    if (idx < 0) return fallback ?? date;
    const wrap = times.findIndex((t, i) => i > 0 && toMinutes(t) < toMinutes(times[i - 1]));
    return wrap >= 0 && idx >= wrap ? addDaysIso(date, 1) : date;
}
