import { ConfirmAction } from '@/components/padel/confirm-action';
import {
    currentRoundTimer,
    RoundCountdown,
    SoundToggle,
    TimeUpOverlay,
    useRemaining,
    useServerOffset,
    useTimeUpAlarm,
} from '@/components/padel/round-clock';
import { Button } from '@/components/ui/button';
import type { Match } from '@/types';
import { router, usePage } from '@inertiajs/react';
import { Loader2, Play } from 'lucide-react';
import { useState } from 'react';
import { type CategoryData, keep } from './types';

/**
 * Americano por tiempo: botón «Iniciar ronda N», cronómetro de la ronda en juego y aviso
 * «¡Tiempo!» con sonido al llegar a 0.
 */
export function RoundControl({ category, matches }: { category: CategoryData; matches: Match[] }) {
    const { server_now } = usePage<{ server_now?: string }>().props;
    const offset = useServerOffset(server_now);
    const minutes = Number(category.match_format.minutes ?? 20);
    const timer = currentRoundTimer(matches, minutes);
    const remaining = useRemaining(timer?.endsAt ?? null, offset);
    const [alarm, closeAlarm] = useTimeUpAlarm(timer, remaining);
    const [busy, setBusy] = useState(false);

    // Siguiente ronda por iniciar: la primera con partidos listos que no están en juego ni terminados.
    const pending = matches.filter((m) => m.ready && !m.done && m.status.value !== 'in_play');
    const next = pending.length ? Math.min(...pending.map((m) => m.round)) : null;
    const start = (round: number) => {
        setBusy(true);
        router.post(route('admin.categories.round.start', { category: category.id, round }), {}, { ...keep, onFinish: () => setBusy(false) });
    };

    return (
        <div className="bg-court-pattern flex flex-wrap items-center gap-4 rounded-2xl p-4 text-white">
            {timer && remaining !== null ? (
                <RoundCountdown remaining={remaining} round={timer.round} className="min-w-48" />
            ) : (
                <div className="min-w-48">
                    <div className="text-[11px] font-bold tracking-wider uppercase opacity-70">Por tiempo · {minutes} min por ronda</div>
                    <div className="text-sm text-white/80">
                        {next ? 'Cuando las parejas estén en sus canchas, inicia la ronda.' : 'No quedan rondas por jugar.'}
                    </div>
                </div>
            )}
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                <SoundToggle className="bg-white/10 text-white hover:bg-white/20" />
                {timer && (
                    <ConfirmAction
                        size="sm"
                        variant="ghost"
                        className="text-white/80 hover:bg-white/10 hover:text-white"
                        title={`Reiniciar el cronómetro de la ronda ${timer.round}`}
                        description={`El cronómetro vuelve a ${minutes}:00 para los partidos de la ronda que siguen en juego.`}
                        href={route('admin.categories.round.start', { category: category.id, round: timer.round })}
                        confirmLabel="Reiniciar"
                    >
                        Reiniciar cronómetro
                    </ConfirmAction>
                )}
                {next !== null && (
                    <Button className="bg-ball text-ball-foreground hover:bg-ball/90 font-bold" disabled={busy} onClick={() => start(next)}>
                        {busy ? <Loader2 className="animate-spin" /> : <Play />} Iniciar ronda {next}
                    </Button>
                )}
            </div>
            <TimeUpOverlay show={alarm} onClose={closeAlarm} round={timer?.round} />
        </div>
    );
}
