import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const WIDTHS = { md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl' } as const;

/**
 * Dialog centred in the middle of the screen the moment it opens.
 * It is drawn straight into <body> (not inside the page), so no animated / transformed parent can push it off-screen;
 * a tall dialog scrolls inside the overlay instead of being cut off at the top.
 */
export function Modal({ title, onClose, children, size = 'md' }: { title: string; onClose: () => void; children: ReactNode; size?: keyof typeof WIDTHS }) {
  // keep the page behind from scrolling while a dialog is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] overflow-y-auto bg-navy-900/40 backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="flex min-h-full items-center justify-center p-4"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div className={`w-full ${WIDTHS[size]} rounded-3xl bg-white p-6 shadow-xl`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-ink-900">{title}</h3>
            <button onClick={onClose} className="grid place-items-center h-8 w-8 rounded-lg text-ink-400 hover:bg-ink-100" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
