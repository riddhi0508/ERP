import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; onClick: () => void };
}

interface ToastContextValue {
  notify: (message: string, kind?: ToastKind, action?: Toast['action']) => void;
  undo: (message: string, onUndo: () => void) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

const iconByKind: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 className="h-5 w-5 text-success-600" />,
  error: <AlertCircle className="h-5 w-5 text-danger-600" />,
  info: <Info className="h-5 w-5 text-steel-600" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const remove = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const notify = useCallback<ToastContextValue['notify']>(
    (message, kind = 'success', action) => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, kind, message, action }]);
      setTimeout(() => remove(id), 4200);
    },
    [remove],
  );

  const undo = useCallback<ToastContextValue['undo']>(
    (message, onUndo) => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, kind: 'info', message, action: { label: 'Undo', onClick: onUndo } }]);
      setTimeout(() => remove(id), 6000);
    },
    [remove],
  );

  const value = useMemo(() => ({ notify, undo }), [notify, undo]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2.5 w-[calc(100vw-2.5rem)] max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="glass rounded-2xl shadow-nav px-4 py-3.5 flex items-center gap-3 animate-slide-in-right"
          >
            <span className="shrink-0">{iconByKind[t.kind]}</span>
            <p className="flex-1 text-sm font-medium text-ink-800">{t.message}</p>
            {t.action && (
              <button
                onClick={() => {
                  t.action?.onClick();
                  remove(t.id);
                }}
                className="text-xs font-semibold text-teal-600 hover:text-teal-700 px-2 py-1 rounded-lg hover:bg-teal-50 transition-colors shrink-0"
              >
                {t.action.label}
              </button>
            )}
            <button
              onClick={() => remove(t.id)}
              className="p-1 rounded-lg text-ink-400 hover:text-ink-700 hover:bg-ink-100 transition-colors shrink-0"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
