import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { History, FilePlus2, Database, Eye, Pencil } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useAsyncList } from '@/features/pricing/useAsyncList';
import { quotationRepository } from '@/repositories';
import { formatCurrency, formatDate } from '@/utils/format';
import type { QuotationListItem } from '@/models';

// Lists quotations saved via save_quotation.php, using the new
// get_quotations.php endpoint (see quotation_api_additions/api in this
// delivery). Previously this page could only guide users back to "New
// Quotation" because no list endpoint existed at all.

export function QuotationListPage() {
  const navigate = useNavigate();
  const { items, loading, error, reload } = useAsyncList<QuotationListItem>(
    () => quotationRepository.list(),
    (a, b) => a.id === b.id,
  );
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (r) =>
        r.quotation_no.toLowerCase().includes(q) ||
        r.client_name.toLowerCase().includes(q),
    );
  }, [items, query]);

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle
          title="Previous Quotations"
          subtitle="Saved quotations from the quotation_anfd table"
          icon={<History className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block w-56">
                <SearchField value={query} onChange={setQuery} placeholder="Search quotation no. or client…" />
              </div>
              <Button size="sm" leftIcon={<FilePlus2 className="h-4 w-4" />} onClick={() => navigate('/portfolio')}>
                New
              </Button>
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search quotation no. or client…" />
        </div>
      </Card>

      {error ? (
        <ErrorState
          message="Couldn't reach get_quotations.php. Make sure it's deployed alongside the other PHP endpoints."
          onRetry={reload}
        />
      ) : loading ? (
        <Card className="p-2">
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => <ShimmerRow key={i} />)}
          </div>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Database className="h-8 w-8" />}
            title={query ? 'No quotations match your search' : 'No quotations saved yet'}
            description={
              query
                ? `Nothing matches "${query}".`
                : 'Quotations you save will appear here, newest first.'
            }
            action={{ label: 'Generate New Quotation', onClick: () => navigate('/portfolio') }}
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((q) => {
            // A quotation that already has a PO number has been converted to an order — shown in green.
            const hasPo = q.po_number != null && String(q.po_number).trim() !== '';
            return (
              <Card
                key={q.id}
                className={`p-4 flex items-center gap-4 ${hasPo ? '!bg-success-50 !border-success-500/40' : ''}`}
                hover
                onClick={() => navigate(`/pdf/${q.id}`)}
              >
                <div className={`grid place-items-center h-11 w-11 rounded-xl shrink-0 ${hasPo ? 'bg-success-100 text-success-700' : 'bg-navy-50 text-navy-700'}`}>
                  <FilePlus2 className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-ink-500 truncate">{q.quotation_no}{hasPo && q.po_number ? ` · PO ${q.po_number}${q.po_date ? ` (${formatDate(q.po_date)})` : ''}` : ''}</p>
                  <p className="text-sm font-semibold text-ink-900 mt-0.5 truncate">
                    {q.product}{q.design_type ? ` · ${q.design_type}` : ''} · {q.variation} · {q.capacity}
                    {q.client_name ? ` · ${q.client_name}` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-navy-800 tabular-nums">{formatCurrency(q.grand_total)}</p>
                  <p className="text-2xs text-ink-400 mt-0.5">{formatDate(q.quotation_date)}</p>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/quotation/${q.id}`); }}
                  className="grid place-items-center h-8 w-8 rounded-lg text-ink-400 hover:text-navy-700 hover:bg-ink-100 transition-colors shrink-0"
                  aria-label="Edit quotation"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <Eye className="h-4 w-4 text-ink-300 shrink-0" />
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
