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
    if (ziggy && typeof window !== 'undefined') {
        window.Ziggy = { ...window.Ziggy, ...(ziggy as Record<string, unknown>) };
    }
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
router.on('invalid', (event) => {
    if (event.detail.response.status === 503) {
        event.preventDefault();
        window.location.href = event.detail.response.request?.responseURL || window.location.href;
    }
});

// This will set light / dark mode on load...
initializeTheme();
