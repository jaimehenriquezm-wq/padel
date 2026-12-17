import '../css/app.css';

import { createInertiaApp, router } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createRoot } from 'react-dom/client';
import { route as routeFn } from 'ziggy-js';
import { initializeTheme } from './hooks/use-appearance';

declare global {
    const route: typeof routeFn;
    interface Window {
        Ziggy: Record<string, unknown>;
    }
}

/**
 * Ziggy guarda la configuración de rutas de la primera carga. Al navegar entre la plataforma
 * y el sitio de un club cambian los parámetros por defecto ({club}), así que se sincronizan
 * con los props de cada página antes de que se renderice.
 */
function syncZiggy(ziggy: unknown) {
    if (!ziggy || typeof window === 'undefined') {
        return;
    }
    // @routes declara `const Ziggy` en el ámbito global (no es window.Ziggy) y route() lee esa constante:
    // hay que modificar ese mismo objeto, no reemplazarlo.
    try {
        const current = new Function('return typeof Ziggy !== "undefined" ? Ziggy : undefined')() as Record<string, unknown> | undefined;
        if (current) {
            Object.assign(current, ziggy as Record<string, unknown>);
        }
    } catch {
        // Sin acceso a la constante (p. ej. una política de seguridad estricta): queda window.Ziggy.
    }
    window.Ziggy = { ...window.Ziggy, ...(ziggy as Record<string, unknown>) };
}

createInertiaApp({
    title: (title) => (title ? `${title} · Padelea` : 'Padelea'),
    resolve: (name) => resolvePageComponent(`./pages/${name}.tsx`, import.meta.glob('./pages/**/*.tsx')),
    setup({ el, App, props }) {
        const root = createRoot(el);

        root.render(
            <App {...props}>
                {({ Component, props: pageProps, key }) => {
                    syncZiggy(pageProps.ziggy);
                    return <Component {...pageProps} key={key} />;
                }}
            </App>,
        );
    },
    progress: {
        color: '#c5f23a',
        showSpinner: false,
    },
});

// Durante un despliegue el servidor responde 503 con la página «Estamos actualizando». En vez de mostrarla
// dentro de la ventana de error de Inertia, se abre completa: se recarga sola y vuelve a la página pedida.
/**
 * Respuestas que no son de Inertia (errores 403, 404, 419, 500 y mantenimiento): en vez del recuadro flotante
 * por defecto se muestra la página de error completa, en español y con su botón para volver.
 */
router.on('invalid', (event) => {
    const { status, data } = event.detail.response;
    if (status === 503) {
        event.preventDefault();
        window.location.href = event.detail.response.request?.responseURL || window.location.href;
    } else if (status === 419) {
        // Sesión expirada: recargar trae un token nuevo y la persona sigue donde estaba.
        event.preventDefault();
        window.location.reload();
    } else if (status >= 400 && typeof data === 'string' && data.includes('<html')) {
        event.preventDefault();
        document.open();
        document.write(data);
        document.close();
    }
});

// This will set light / dark mode on load...
initializeTheme();
