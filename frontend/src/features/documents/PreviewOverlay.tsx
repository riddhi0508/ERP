import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/widgets/Button';

/**
 * Full-screen look at a document that has NOT been saved yet (the wizard keeps all its entries underneath, so
 * "Back to editing" returns exactly where you were). Esc closes it. `action` is usually the Create / Save button.
 */
export function PreviewOverlay({ title, onClose, action, children }: { title: string; onClose: () => void; action?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[65] overflow-y-auto bg-ink-100" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-ink-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
        <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={onClose}>Back to editing</Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink-900">{title}</p>
          <p className="truncate text-xs text-ink-500">Preview — not saved yet</p>
        </div>
        {action}
      </div>
      <div className="px-3 py-6 sm:px-6">{children}</div>
    </div>,
    document.body,
  );
}
