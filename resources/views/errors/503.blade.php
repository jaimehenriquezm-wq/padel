<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    {{-- Se recarga sola: cuando termina la actualización, la persona vuelve a donde estaba. --}}
    <meta http-equiv="refresh" content="15">
    <title>Estamos actualizando · Padelea</title>
    {{-- Sin Vite: esta página se muestra justo mientras se compila el sitio. --}}
    <style>
        * { box-sizing: border-box; }
        html, body { height: 100%; margin: 0; }
        body {
            display: flex; align-items: center; justify-content: center; padding: 24px;
            font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
            color: #f1f5f9; background: #0c1f30;
            background-image: radial-gradient(circle at 20% 10%, rgba(197, 242, 58, .10), transparent 40%),
                              radial-gradient(circle at 85% 90%, rgba(8, 145, 178, .25), transparent 45%);
        }
        .card { max-width: 440px; text-align: center; }
        .ball {
            width: 64px; height: 64px; margin: 0 auto 28px; border-radius: 50%;
            background: #c5f23a; position: relative; animation: bounce 1.1s ease-in-out infinite;
            box-shadow: 0 12px 30px rgba(197, 242, 58, .25);
        }
        .ball::before, .ball::after {
            content: ""; position: absolute; top: 8px; bottom: 8px; width: 34px; border: 3px solid #0c1f30; border-radius: 50%;
        }
        .ball::before { left: -20px; border-left-color: transparent; border-top-color: transparent; border-bottom-color: transparent; }
        .ball::after { right: -20px; border-right-color: transparent; border-top-color: transparent; border-bottom-color: transparent; }
        @keyframes bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-14px); } }
        .brand { font-weight: 800; letter-spacing: .14em; text-transform: uppercase; font-size: 12px; color: #c5f23a; margin-bottom: 10px; }
        h1 { font-size: 28px; line-height: 1.2; margin: 0 0 12px; }
        p { margin: 0; color: #cbd5e1; line-height: 1.55; }
        .hint { margin-top: 24px; font-size: 13px; color: #94a3b8; }
        @media (prefers-reduced-motion: reduce) { .ball { animation: none; } }
    </style>
</head>
<body>
    <main class="card">
        <div class="ball" aria-hidden="true"></div>
        <div class="brand">Padelea</div>
        <h1>Estamos actualizando</h1>
        <p>Estamos sumando mejoras al sistema. Volvemos en un minuto.</p>
        <p class="hint">Esta página se recarga sola. No se perdió nada de lo que guardaste.</p>
    </main>
</body>
</html>
