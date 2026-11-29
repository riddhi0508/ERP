import type { ReactNode } from 'react';
import { Inbox, AlertTriangle } from 'lucide-react';
import { Button } from './Button';

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="grid place-items-center h-16 w-16 rounded-2xl bg-ink-100 text-ink-400">
        {icon ?? <Inbox className="h-8 w-8" />}
      </div>
      <h3 className="mt-5 text-base font-semibold text-ink-800">{title}</h3>
      {description && <p className="mt-1.5 text-sm text-ink-500 max-w-sm">{description}</p>}
      {action && (
        <Button className="mt-5" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="grid place-items-center h-16 w-16 rounded-2xl bg-danger-50 text-danger-600">
        <AlertTriangle className="h-8 w-8" />
      </div>
      <h3 className="mt-5 text-base font-semibold text-ink-800">{title}</h3>
      {message && <p className="mt-1.5 text-sm text-ink-500 max-w-sm">{message}</p>}
      {onRetry && (
        <Button variant="outline" className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

interface LoadingOverlayProps {
  visible: boolean;
  label?: string;
}

export function LoadingOverlay({ visible, label = 'Saving…' }: LoadingOverlayProps) {
  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-900/30 backdrop-blur-sm animate-fade-in">
      <div className="glass rounded-2xl px-6 py-5 flex items-center gap-3 shadow-nav">
        <span className="h-5 w-5 rounded-full border-2 border-navy-200 border-t-navy-700 animate-spin" />
        <span className="text-sm font-medium text-navy-800">{label}</span>
      </div>
    </div>
  );
}
