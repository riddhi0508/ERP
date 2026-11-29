import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from './Button';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Wait for the fixed dialog to mount, then bring its save card into view.
    // Focusing with preventScroll keeps the focus change from fighting the
    // deliberate smooth scroll.
    const frame = requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    cardRef.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-navy-900/40 backdrop-blur-sm animate-fade-in">
      <div
        ref={cardRef}
        tabIndex={-1}
        className="w-full max-w-md bg-white rounded-2xl shadow-nav animate-scale-in"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between p-5 pb-3">
          <div className="flex items-start gap-3">
            <div
              className={[
                'grid place-items-center h-10 w-10 rounded-xl shrink-0',
                variant === 'danger' ? 'bg-danger-50 text-danger-600' : 'bg-navy-50 text-navy-700',
              ].join(' ')}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-ink-900">{title}</h3>
            </div>
          </div>
          <button
            onClick={onCancel}
            disabled={loading}
            className="p-1.5 rounded-lg text-ink-400 hover:text-ink-700 hover:bg-ink-100 transition-colors"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {description && (
          <div className="px-5 pb-4 text-sm text-ink-600 leading-relaxed">{description}</div>
        )}
        <div className="flex items-center justify-end gap-2.5 p-4 bg-ink-50 rounded-b-2xl">
          <Button variant="ghost" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={variant === 'danger' ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
