import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { SearchSelect } from '@/widgets/SearchSelect';
import { BookOpen, ChevronDown, ChevronRight, FileText, FileType2, Folder, FolderOpen, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { ConfirmDialog } from '@/widgets/ConfirmDialog';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAsyncList } from '@/features/pricing/useAsyncList';
import { proformaInvoiceRepository } from '@/repositories';
import { currentFy, sortFyDesc } from '@/shared/fy';
import { formatCurrency, formatDate } from '@/utils/format';
import type { ProformaInvoiceListItem } from '@/models';

// Proforma invoices as folders:  Company  ▸  Financial year  ▸  invoices.
//
// Two master switchers sit on top — "Switch by Company" and "Switch by Year" — and are kept in the URL
// (?company=3&fy=2026-27), so a filtered view can be bookmarked, and the wizard lands here after
// Create with the new invoice's folder already open and the invoice highlighted.
// The folders are a view over the database (company_id + financial year of each PI), not copies of files:
// a new invoice appears in the right company/year folder the moment it is saved.

interface YearFolder { fy: string; items: ProformaInvoiceListItem[]; total: number }
interface CompanyFolder { companyId: number; name: string; years: YearFolder[]; count: number; total: number }

const selectCls =
  'h-11 w-full rounded-2xl border border-ink-200 bg-white px-3.5 text-sm text-ink-900 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

export function buildFolders(items: ProformaInvoiceListItem[]): CompanyFolder[] {
  const byCompany = new Map<number, ProformaInvoiceListItem[]>();
  for (const pi of items) byCompany.set(pi.company_id, [...(byCompany.get(pi.company_id) ?? []), pi]);
  return Array.from(byCompany.entries())
    .map(([companyId, list]) => {
      const byYear = new Map<string, ProformaInvoiceListItem[]>();
      for (const pi of list) byYear.set(pi.pi_fy, [...(byYear.get(pi.pi_fy) ?? []), pi]);
      const years: YearFolder[] = sortFyDesc(Array.from(byYear.keys())).map((fy) => {
        const yi = (byYear.get(fy) ?? []).sort((a, b) => b.pi_date.localeCompare(a.pi_date) || b.id - a.id);
        return { fy, items: yi, total: yi.reduce((s, p) => s + p.invoice_value, 0) };
      });
      return { companyId, name: list[0].company_name, years, count: list.length, total: list.reduce((s, p) => s + p.invoice_value, 0) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function ProformaInvoiceFoldersPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const companyFilter = params.get('company') ?? 'all';
  const yearFilter = params.get('fy') ?? 'all';
  const highlight = Number(params.get('highlight')) || 0;

  const { items, loading, error, reload } = useAsyncList<ProformaInvoiceListItem>(
    () => proformaInvoiceRepository.list(),
    (a, b) => a.id === b.id,
  );
  const [open, setOpen] = useState<Set<string>>(new Set());
  const { can } = useAuth();
  const [toDelete, setToDelete] = useState<ProformaInvoiceListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ---- switchers --------------------------------------------------------------------------------
  const companyOptions = useMemo(() => buildFolders(items).map((f) => ({ id: f.companyId, name: f.name, count: f.count })), [items]);
  const yearOptions = useMemo(() => sortFyDesc(Array.from(new Set(items.map((p) => p.pi_fy)))), [items]);

  function setFilter(key: 'company' | 'fy', value: string) {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(key); else next.set(key, value);
    next.delete('highlight');
    setParams(next, { replace: true });
  }

  const filtered = useMemo(
    () => items.filter((p) => (companyFilter === 'all' || String(p.company_id) === companyFilter) && (yearFilter === 'all' || p.pi_fy === yearFilter)),
    [items, companyFilter, yearFilter],
  );
  const folders = useMemo(() => buildFolders(filtered), [filtered]);
  const grandTotal = filtered.reduce((s, p) => s + p.invoice_value, 0);

  // Folders open themselves when a switcher narrows the view or an invoice was just created.
  useEffect(() => {
    if (loading) return;
    const next = new Set<string>();
    const narrowed = companyFilter !== 'all' || yearFilter !== 'all' || highlight > 0;
    if (narrowed) {
      for (const f of folders) {
        next.add(`c:${f.companyId}`);
        for (const y of f.years) next.add(`y:${f.companyId}:${y.fy}`);
      }
    }
    setOpen(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, companyFilter, yearFilter, highlight, items.length]);

  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const expandAll = () => setOpen(new Set(folders.flatMap((f) => [`c:${f.companyId}`, ...f.years.map((y) => `y:${f.companyId}:${y.fy}`)])));
  const collapseAll = () => setOpen(new Set());

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await proformaInvoiceRepository.remove(toDelete.id);
      toast.notify(`Proforma invoice ${toDelete.pi_number} deleted`);
      setToDelete(null);
      reload();
    } catch (e) {
      toast.notify(`Failed to delete: ${e instanceof Error ? e.message : 'Unknown error'}`, 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle
          title="Proforma Invoices"
          subtitle="Folders by company, then by financial year"
          icon={<Receipt className="h-5 w-5" />}
          action={can('proforma_invoices.create') ? (
            <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/proforma-invoice/new')}>
              New PI
            </Button>) : undefined
          }
        />

        {/* the two master switchers */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <SearchSelect
              id="pi-switch-company"
              label="Switch by Company"
              value={companyFilter === 'all' ? '' : companyFilter}
              onChange={(v) => setFilter('company', v || 'all')}
              options={companyOptions.map((c) => ({ value: String(c.id), label: c.name, hint: `${c.count} invoice${c.count === 1 ? '' : 's'}` }))}
              placeholder="All companies — type to search…"
              recents
            />
          </div>
          <div>
            <label htmlFor="pi-switch-year" className="mb-1.5 block text-xs font-medium text-ink-600">Switch by Year</label>
            <select id="pi-switch-year" value={yearFilter} onChange={(e) => setFilter('fy', e.target.value)} className={selectCls}>
              <option value="all">All years</option>
              {yearOptions.map((fy) => <option key={fy} value={fy}>{fy}{fy === currentFy() ? ' (current)' : ''}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
          <p>{filtered.length} invoice{filtered.length === 1 ? '' : 's'} · invoice value {formatCurrency(grandTotal)}</p>
          <div className="flex items-center gap-3">
            {companyFilter !== 'all' && (
              <button className="font-medium text-steel-600 hover:text-navy-700" onClick={() => navigate(`/ledger?company=${companyFilter}&fy=${yearFilter !== 'all' ? yearFilter : currentFy()}`)}>
                Open ledger
              </button>
            )}
            <button className="font-medium text-steel-600 hover:text-navy-700" onClick={expandAll}>Expand all</button>
            <button className="font-medium text-steel-600 hover:text-navy-700" onClick={collapseAll}>Collapse all</button>
          </div>
        </div>
      </Card>

      {error ? (
        <ErrorState message="Couldn't reach get_pis.php. Make sure the proforma invoice files are deployed alongside the other PHP endpoints." onRetry={reload} />
      ) : loading ? (
        <Card className="p-2"><div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <ShimmerRow key={i} />)}</div></Card>
      ) : folders.length === 0 ? (
        <Card>
          <EmptyState
            title={items.length === 0 ? 'No proforma invoices yet' : 'Nothing in this company / year'}
            description={items.length === 0 ? 'Create the first one — it will be filed under its company and financial year.' : 'Try switching the company or the year.'}
            action={can('proforma_invoices.create') ? { label: 'New Proforma Invoice', onClick: () => navigate('/proforma-invoice/new') } : undefined}
          />
        </Card>
      ) : (
        <div className="space-y-3" role="tree" aria-label="Proforma invoice folders">
          {folders.map((f) => {
            const cKey = `c:${f.companyId}`;
            const cOpen = open.has(cKey);
            return (
              <Card key={f.companyId} className="overflow-hidden">
                <div className="flex items-center gap-2 pr-3">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 text-left hover:bg-ink-50"
                    onClick={() => toggle(cKey)}
                    aria-expanded={cOpen}
                    role="treeitem"
                    aria-selected={cOpen}
                  >
                    {cOpen ? <FolderOpen className="h-5 w-5 shrink-0 text-warning-600" /> : <Folder className="h-5 w-5 shrink-0 text-warning-600" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-900">{f.name}</span>
                      <span className="block text-xs text-ink-500">{f.count} invoice{f.count === 1 ? '' : 's'} · {f.years.length} year folder{f.years.length === 1 ? '' : 's'}</span>
                    </span>
                    <span className="text-sm font-bold tabular-nums text-navy-800">{formatCurrency(f.total)}</span>
                    {cOpen ? <ChevronDown className="h-4 w-4 text-ink-400" /> : <ChevronRight className="h-4 w-4 text-ink-400" />}
                  </button>
                  <button
                    onClick={() => navigate(`/ledger?company=${f.companyId}&fy=${yearFilter !== 'all' ? yearFilter : currentFy()}`)}
                    className="grid h-9 w-9 place-items-center rounded-lg text-ink-400 transition-colors hover:bg-ink-100 hover:text-navy-700"
                    aria-label={`Open ledger of ${f.name}`}
                    title="Open ledger"
                  >
                    <BookOpen className="h-4 w-4" />
                  </button>
                </div>

                {cOpen && (
                  <div className="space-y-2 border-t border-ink-100 bg-ink-50/50 p-3" role="group">
                    {f.years.map((y) => {
                      const yKey = `y:${f.companyId}:${y.fy}`;
                      const yOpen = open.has(yKey);
                      return (
                        <div key={y.fy} className="rounded-xl border border-ink-100 bg-white">
                          <button
                            className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-ink-50"
                            onClick={() => toggle(yKey)}
                            aria-expanded={yOpen}
                            role="treeitem"
                            aria-selected={yOpen}
                          >
                            {yOpen ? <FolderOpen className="h-4 w-4 shrink-0 text-steel-500" /> : <Folder className="h-4 w-4 shrink-0 text-steel-500" />}
                            <span className="flex-1 text-sm font-medium text-ink-800">{y.fy}{y.fy === currentFy() ? ' · current' : ''}</span>
                            <span className="text-xs text-ink-500">{y.items.length} invoice{y.items.length === 1 ? '' : 's'}</span>
                            <span className="w-28 text-right text-sm font-semibold tabular-nums text-ink-800">{formatCurrency(y.total)}</span>
                            {yOpen ? <ChevronDown className="h-4 w-4 text-ink-400" /> : <ChevronRight className="h-4 w-4 text-ink-400" />}
                          </button>
                          {yOpen && (
                            <ul className="divide-y divide-ink-100 border-t border-ink-100" role="group">
                              {y.items.map((pi) => (
                                <li key={pi.id} role="treeitem" aria-selected={pi.id === highlight} tabIndex={0}
                                  onClick={() => navigate(`/proforma-invoice/${pi.id}`)}
                                  onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) navigate(`/proforma-invoice/${pi.id}`); }}
                                  className={`flex cursor-pointer items-center gap-3 px-3.5 py-2.5 outline-none hover:bg-ink-50 focus-visible:ring-2 focus-visible:ring-teal-500/40 ${pi.id === highlight ? 'bg-success-50' : ''}`}>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold text-ink-900">P/I {pi.pi_number}</p>
                                    <p className="truncate text-xs text-ink-500">{formatDate(pi.pi_date)}{pi.po_number ? ` · PO ${pi.po_number}` : ''}</p>
                                  </div>
                                  <div className="text-right">
                                    <p className="text-sm font-bold tabular-nums text-navy-800">{formatCurrency(pi.invoice_value)}</p>
                                    {(pi.advance > 0 || pi.net_payable !== pi.invoice_value) && (
                                      <p className="text-2xs text-ink-500">Net payable {formatCurrency(pi.net_payable)}</p>
                                    )}
                                  </div>
                                  <IconBtn label="Download PDF" onClick={() => window.open(proformaInvoiceRepository.pdfUrl(pi.id), '_blank')}><FileText className="h-4 w-4" /></IconBtn>
                                  <IconBtn label="Download Word" onClick={() => window.open(proformaInvoiceRepository.docxUrl(pi.id), '_blank')}><FileType2 className="h-4 w-4" /></IconBtn>
                                  {can('proforma_invoices.edit') && <IconBtn label="Edit" onClick={() => navigate(`/proforma-invoice/${pi.id}/edit`)}><Pencil className="h-3.5 w-3.5" /></IconBtn>}
                                  {can('proforma_invoices.delete') && <IconBtn label="Delete" danger onClick={() => setToDelete(pi)}><Trash2 className="h-3.5 w-3.5" /></IconBtn>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this proforma invoice?"
        description={toDelete ? `P/I ${toDelete.pi_number} for ${toDelete.company_name} will be removed, and the company's ledger will no longer include it. Its number is not reused.` : ''}
        confirmLabel="Delete"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-label={label}
      title={label}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-400 transition-colors hover:bg-ink-100 ${danger ? 'hover:text-danger-600' : 'hover:text-navy-700'}`}
    >
      {children}
    </button>
  );
}
