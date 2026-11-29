import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/widgets/Button';

/** Title + back button on the left, actions on the right — the bar above an opened PI / PO. */
export function DocumentToolbar({ title, subtitle, onBack, children }: { title: string; subtitle?: string; onBack: () => void; children?: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-wrap items-center gap-3 pb-4 print:hidden">
      <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>Back</Button>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-lg font-bold text-ink-900">{title}</h2>
        {subtitle && <p className="truncate text-sm text-ink-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
