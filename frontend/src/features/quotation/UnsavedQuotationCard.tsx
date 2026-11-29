import { useNavigate } from 'react-router-dom';
import { ArrowRight, FilePenLine, X } from 'lucide-react';
import { Card } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { relativeTime } from '@/utils/format';
import { useWizard } from './WizardContext';

/**
 * Shown on the dashboard / home while a quotation has been started but not saved.
 * The draft lives in the browser session (see WizardContext) and is wiped on logout.
 * "Resume" goes back to the form exactly as it was; the × throws the draft away for good.
 */
export function UnsavedQuotationCard() {
  const wizard = useWizard();
  const navigate = useNavigate();
  const d = wizard.state.draft as Record<string, unknown> | undefined;
  if (!d || !d.product) return null;

  const title = [d.product, d.designType, d.variation, d.capacityLabel].filter(Boolean).join(' · ');
  const customer = typeof d.customerName === 'string' && d.customerName ? d.customerName : 'No company chosen yet';
  const savedAt = typeof d.savedAt === 'string' ? d.savedAt : '';

  function discard() {
    if (!window.confirm('Discard this unsaved quotation? Everything you entered will be lost.')) return;
    wizard.reset();
  }

  return (
    <Card className="relative border-2 border-dashed border-warning-400 bg-warning-50/60 p-5">
      <button
        type="button"
        onClick={discard}
        className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-ink-500 hover:bg-white hover:text-danger-600"
        aria-label="Discard unsaved quotation"
        title="Discard this draft"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex flex-wrap items-center gap-4 pr-10">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-warning-700 shadow-sm"><FilePenLine className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wide text-warning-800">Unsaved Quotation</p>
          <p className="mt-0.5 truncate text-base font-semibold text-ink-900">{title}</p>
          <p className="truncate text-sm text-ink-600">
            {customer}{d.quotationNo ? ` · ${String(d.quotationNo)}` : ''}{savedAt ? ` · edited ${relativeTime(savedAt)}` : ''}
          </p>
        </div>
        <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={() => navigate('/quotation/new')}>Resume</Button>
      </div>
    </Card>
  );
}
