import { cn } from '@/lib/utils';
import type { Match } from '@/types';
import { usePage } from '@inertiajs/react';
import { Bell, BellOff, Timer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * Cronómetro de los americanos por tiempo. La ronda en juego es la última con partidos «En juego»;
 * termina «minutos» después del inicio. La hora se calcula con la del servidor para que el panel,
 * la TV y los celulares marquen lo mismo.
 */

export interface RoundTimer {
    round: number;
    startedAt: number;
    endsAt: number;
}

/** Ronda en juego (la última con partidos en juego y hora de inicio) y cuándo termina. */
export function currentRoundTimer(matches: Match[], minutes: number): RoundTimer | null {
    const live = matches.filter((m) => m.status.value === 'in_play' && m.started_at);
    if (live.length === 0) return null;
    const round = Math.max(...live.map((m) => m.round));
    const startedAt = Math.min(...live.filter((m) => m.round === round).map((m) => Date.parse(m.started_at!)));
    return { round, startedAt, endsAt: startedAt + minutes * 60_000 };
}

/** Desfase entre el reloj del servidor y el del navegador (ms). */
export function useServerOffset(serverNow?: string | null): number {
    // Se recalcula con cada respuesta del servidor (las visitas parciales traen un server_now nuevo).
    return useMemo(() => (serverNow ? Date.parse(serverNow) - Date.now() : 0), [serverNow]);
}

/** Milisegundos que faltan (negativo si ya pasó), actualizado cada medio segundo. */
export function useRemaining(endsAt: number | null, offset: number): number | null {
    const [now, setNow] = useState(() => Date.now() + offset);
    useEffect(() => {
        if (endsAt === null) return;
        setNow(Date.now() + offset);
        const id = window.setInterval(() => setNow(Date.now() + offset), 500);
        return () => window.clearInterval(id);
    }, [endsAt, offset]);
    return endsAt === null ? null : endsAt - now;
}

export function formatClock(ms: number): string {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ── Sonido (Web Audio, sin archivos) ──────────────────────────────────

let audio: AudioContext | null = null;

/** Los navegadores sólo permiten sonar después de un clic: este lo habilita. */
export function enableSound(): boolean {
    try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return false;
        audio ??= new Ctx();
        void audio.resume();
        return true;
    } catch {
        return false;
    }
}

/** Tres pitidos cortos y uno largo, como la bocina de fin de ronda. */
export function playTimeUp(): void {
    if (!audio) return;
    const t0 = audio.currentTime + 0.05;
    const beeps: [number, number][] = [
        [0, 0.25],
        [0.4, 0.25],
        [0.8, 0.25],
        [1.2, 0.9],
    ];
    for (const [start, length] of beeps) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'square';
        osc.frequency.value = start >= 1.2 ? 660 : 880;
        gain.gain.setValueAtTime(0.0001, t0 + start);
        gain.gain.exponentialRampToValueAtTime(0.35, t0 + start + 0.02);
        gain.gain.setValueAtTime(0.35, t0 + start + length - 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + length);
        osc.connect(gain).connect(audio.destination);
        osc.start(t0 + start);
        osc.stop(t0 + start + length + 0.02);
    }
}

/**
 * Avisa cuando el cronómetro llega a 0 mientras la página está abierta: suena y devuelve true
 * durante `seconds` segundos (o hasta cerrar el aviso). Una ronda ya vencida al abrir no suena.
 */
export function useTimeUpAlarm(timer: RoundTimer | null, remaining: number | null, seconds = 45): [boolean, () => void] {
    const [alarmFor, setAlarmFor] = useState<number | null>(null);
    const armed = useRef<string | null>(null);
    const key = timer ? `${timer.round}-${timer.endsAt}` : null;

    useEffect(() => {
        if (key === null || remaining === null) return;
        if (remaining > 0) {
            armed.current = key; // la vimos correr: al llegar a 0 suena
        } else if (armed.current === key) {
            armed.current = null;
            setAlarmFor(timer!.endsAt);
            playTimeUp();
        }
    }, [key, remaining, timer]);

    useEffect(() => {
        if (alarmFor === null) return;
        const id = window.setTimeout(() => setAlarmFor(null), seconds * 1000);
        return () => window.clearTimeout(id);
    }, [alarmFor, seconds]);

    return [alarmFor !== null && timer?.endsAt === alarmFor, () => setAlarmFor(null)];
}

/** Botón para habilitar el sonido del aviso de fin de ronda. */
export function SoundToggle({ className }: { className?: string }) {
    const [on, setOn] = useState(false);
    return (
        <button
            type="button"
            onClick={() => {
                if (on) return;
                if (enableSound()) {
                    setOn(true);
                    playTimeUp();
                }
            }}
            className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition', className)}
            title={on ? 'El aviso de fin de ronda sonará' : 'Toca para que suene el aviso de fin de ronda'}
        >
            {on ? <Bell className="size-3.5" /> : <BellOff className="size-3.5" />}
            {on ? 'Sonido activado' : 'Activar sonido'}
        </button>
    );
}

/** Cuenta regresiva de la ronda. */
export function RoundCountdown({
    remaining,
    round,
    className,
    big = false,
}: {
    remaining: number;
    round: number;
    className?: string;
    big?: boolean;
}) {
    const over = remaining <= 0;
    const last = remaining > 0 && remaining <= 60_000;
    return (
        <div className={cn('flex items-center gap-3', className)}>
            <Timer className={cn(big ? 'size-10' : 'size-5', over ? 'text-rose-500' : last ? 'text-amber-500' : 'opacity-70')} />
            <div>
                <div className={cn('font-bold tracking-wider uppercase opacity-70', big ? 'text-base' : 'text-[11px]')}>Ronda {round}</div>
                <div
                    className={cn(
                        'tabular font-mono leading-none font-black',
                        big ? 'text-7xl' : 'text-3xl',
                        over ? 'animate-pulse text-rose-500' : last ? 'text-amber-500' : '',
                    )}
                >
                    {over ? '¡Tiempo!' : formatClock(remaining)}
                </div>
            </div>
        </div>
    );
}

/** Aviso grande a pantalla completa al terminar la ronda. */
export function TimeUpOverlay({ show, onClose, round }: { show: boolean; onClose: () => void; round?: number }) {
    if (!show) return null;
    return (
        <div
            role="alertdialog"
            aria-live="assertive"
            onClick={onClose}
            className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center bg-rose-600/95 p-8 text-center text-white"
        >
            <div className="font-display animate-pulse text-[18vw] leading-none font-black sm:text-[12vw]">¡Tiempo!</div>
            <div className="mt-6 max-w-5xl text-3xl font-bold sm:text-5xl">Anoten resultados y roten de cancha</div>
            {round && <div className="mt-4 text-xl text-white/80">Terminó la ronda {round}</div>}
            <div className="mt-10 text-sm text-white/70">Toca para cerrar</div>
        </div>
    );
}

/** Cronómetro compacto para las páginas públicas: sólo aparece con una ronda en juego. */
export function LiveRoundClock({ matches, minutes, className }: { matches: Match[]; minutes: number; className?: string }) {
    const { server_now } = usePage<{ server_now?: string }>().props;
    const offset = useServerOffset(server_now);
    const timer = currentRoundTimer(matches, minutes);
    const remaining = useRemaining(timer?.endsAt ?? null, offset);
    if (!timer || remaining === null) return null;
    return (
        <div className={cn('bg-court-pattern flex items-center justify-between gap-4 rounded-2xl px-5 py-4 text-white', className)}>
            <RoundCountdown remaining={remaining} round={timer.round} />
            <div className="text-right text-xs text-white/70">
                {remaining > 0 ? `${minutes} min por ronda` : 'Anoten resultados y roten de cancha'}
            </div>
        </div>
    );
}
