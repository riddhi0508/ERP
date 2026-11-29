import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { pushRecentCompany } from '@/shared/recentCompanies';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, FileText, Eye } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { ShimmerRow } from '@/widgets/Shimmer';
import { ErrorState, EmptyState } from '@/widgets/State';
import { companyRepository, quotationRepository } from '@/repositories';
import { formatCurrency, formatDate } from '@/utils/format';
import type { Company, QuotationListItem } from '@/models';

// Rajyog's company page -> click a company -> every quotation raised for
// that company, including its PO number. get_quotations.php doesn't
// support filtering by client server-side yet, so this fetches the full
// list and filters by company_name client-side — fine at this data volume,
// but worth adding a `?company_id=` param server-side if the list grows large.

export function CompanyQuotationsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [company, setCompany] = useState<Company | null>(null);
  const [quotations, setQuotations] = useState<QuotationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const [companies, allQuotations] = await Promise.all([
          companyRepository.list(),
          quotationRepository.list(),
        ]);
        if (!active) return;
        const match = companies.find((c) => String(c.company_id) === id) ?? null;
        setCompany(match);
        if (match) pushRecentCompany(user?.id, match.company_name);   // opening a company counts as "recently viewed"
        setQuotations(
          match ? allQuotations.filter((q) => q.client_name === match.company_name) : [],
        );
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [id]);

  const sorted = useMemo(
    () => [...quotations].sort((a, b) => b.id - a.id),
    [quotations],
  );

  if (error) return <ErrorState message="Couldn't load this company's quotations." onRetry={() => navigate(0)} />;

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/companies')}
          className="grid place-items-center h-10 w-10 rounded-xl text-ink-600 hover:bg-ink-100 transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink-900 truncate">{company?.company_name ?? (loading ? 'Loading…' : 'Company')}</h2>
          <p className="text-sm text-ink-500">{company?.location}</p>
        </div>
      </div>

      <Card className="p-5">
        <SectionTitle
          title="Quotations"
          subtitle={company ? `All quotations raised for ${company.company_name}` : undefined}
          icon={<Building2 className="h-5 w-5" />}
        />
      </Card>

      {loading ? (
        <Card className="p-2">
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => <ShimmerRow key={i} />)}
          </div>
        </Card>
      ) : sorted.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText className="h-8 w-8" />}
            title="No quotations for this company yet"
            description="Quotations saved for this client will show up here."
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {sorted.map((q) => (
            <Card
              key={q.id}
              className={`p-4 flex items-center gap-4 ${q.po_number?.trim() ? '!border-success-300 !bg-success-50' : ''}`}   // a PO number = order received: green
              hover
              onClick={() => navigate(`/pdf/${q.id}`)}
            >
              <div className={`grid place-items-center h-11 w-11 rounded-xl shrink-0 ${q.po_number?.trim() ? 'bg-success-100 text-success-700' : 'bg-navy-50 text-navy-700'}`}>
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-900 truncate">{q.quotation_no}</p>
                <p className="text-xs text-ink-500 mt-0.5 truncate">
                  {q.product}{q.design_type ? ` · ${q.design_type}` : ''} · {q.variation} · {q.capacity}
                  {q.po_number ? ` · PO ${q.po_number}${q.po_date ? ` (${formatDate(q.po_date)})` : ''}` : ' · No PO number yet'}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-bold text-navy-800 tabular-nums">{formatCurrency(q.grand_total)}</p>
                <p className="text-2xs text-ink-400 mt-0.5">{formatDate(q.quotation_date)}</p>
              </div>
              <Eye className="h-4 w-4 text-ink-300 shrink-0" />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
