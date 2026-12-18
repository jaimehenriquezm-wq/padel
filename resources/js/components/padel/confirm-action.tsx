import { Button, type ButtonProps } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { router } from '@inertiajs/react';
import { useState } from 'react';

/**
 * Botón que pide confirmación antes de enviar una acción (POST/DELETE).
 * Con `reasonLabel` pide además un motivo, que se envía como `reasonField`.
 */
export function ConfirmAction({
    title,
    description,
    href,
    method = 'post',
    data = {},
    confirmLabel = 'Confirmar',
    reasonLabel,
    reasonField = 'reason',
    reasonRequired = false,
    destructive = false,
    onSuccess,
    children,
    ...buttonProps
}: {
    title: string;
    description?: React.ReactNode;
    href: string;
    method?: 'post' | 'delete' | 'put';
    data?: Record<string, string | number | boolean | null>;
    confirmLabel?: string;
    reasonLabel?: string;
    reasonField?: string;
    reasonRequired?: boolean;
    destructive?: boolean;
    /** Se llama si la acción terminó sin error (p. ej. para cerrar un panel). */
    onSuccess?: () => void;
    children: React.ReactNode;
} & ButtonProps) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        router.visit(href, {
            method,
            data: reasonLabel ? { ...data, [reasonField]: reason } : data,
            preserveScroll: true,
            preserveState: true,
            onSuccess: (page) => {
                if (!(page.props.flash as { error?: string | null } | undefined)?.error) onSuccess?.();
            },
            onFinish: () => {
                setBusy(false);
                setOpen(false);
                setReason('');
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button {...buttonProps}>{children}</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    {description && <DialogDescription>{description}</DialogDescription>}
                </DialogHeader>
                {reasonLabel && <Textarea placeholder={reasonLabel} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />}
                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => setOpen(false)}>
                        Volver
                    </Button>
                    <Button
                        variant={destructive ? 'destructive' : 'default'}
                        onClick={submit}
                        disabled={busy || (reasonRequired && reason.trim() === '')}
                    >
                        {confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
