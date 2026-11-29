import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, ClipboardList, Eye, FileText, FileType2, Folder, FolderOpen, Pencil, Plus } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchSelect } from '@/widgets/SearchSelect';
import { SearchField } from '@/widgets/Field';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useAsyncList } from '@/features/pricing/useAsyncList';
import { purchaseOrderRepository } from '@/repositories';
import { useAuth } from '@/auth/AuthContext';
import { currentFy, fyOfIso, sortFyDesc } from '@/shared/fy';
import { formatCurrency, formatDate } from '@/utils/format';
import type { PurchaseOrderListItem } from '@/models';

// Purchase orders as folders:  Company  ▸  Financial year  ▸  purchase orders  (same as the Proforma Invoice app).
//
// Two master switchers sit on top — "Switch by Company" and "Switch by Year" — and are kept in the URL
// (?company=c3&fy=2026-27), so a filtered view can be bookmarked. The folders are a view over the database
// (company + financial year of each PO's date), not copies of files: a new PO appears in the right
// company/year folder the moment it is saved.

interface YearFolder { fy: string; items: PurchaseOrderListItem[]; total: number }
interface CompanyFolder { key: string; name: string; years: YearFolder[]; count: number; total: number }

const selectCls =
  'h-11 w-full rounded-2xl border border-ink-200 bg-white px-3.5 text-sm text-ink-900 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

/** "c3" for a company in the company list; "n:<name>" for a PO whose company is only typed text. */
const companyKey = (po: PurchaseOrderListItem) => (po.company_id > 0 ? `c${po.company_id}` : `n:${(po.company_name || po.vendor_name).trim().toLowerCase()}`);
const poFy = (po: PurchaseOrderListItem) => fyOfIso(po.po_date);

function buildFolders(items: PurchaseOrderListItem[]): CompanyFolder[] {
  const byCompany = new Map<string, PurchaseOrderListItem[]>();
  for (const po of items) byCompany.set(companyKey(po), [...(byCompany.get(companyKey(po)) ?? []), po]);
  return Array.from(byCompany.entries())
    .map(([key, list]) => {
      const byYear = new Map<string, PurchaseOrderListItem[]>();
      for (const po of list) byYear.set(poFy(po), [...(byYear.get(poFy(po)) ?? []), po]);
      const years: YearFolder[] = sortFyDesc(Array.from(byYear.keys())).map((fy) => {
        const yi = [...(byYear.get(fy) ?? [])].sort((a, b) => b.po_date.localeCompare(a.po_date) || b.id - a.id);
        return { fy, items: yi, total: yi.reduce((s, p) => s + p.total_with_gst, 0) };
      });
      return { key, name: list[0].company_name || list[0].vendor_name || 'Unnamed company', years, count: list.length, total: list.reduce((s, p) => s + p.total_with_gst, 0) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function PurchaseOrderFoldersPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canCreate = can('purchase_orders.create');
  const canEdit = can('purchase_orders.edit');
  const canDownload = can('purchase_orders.download');
  const [params, setParams] = useSearchParams();
  const companyFilter = params.get('company') ?? 'all';
  const yearFilter = params.get('fy') ?? 'all';
  const highlight = Number(params.get('highlight')) || 0;
  const [query, setQuery] = useState('');

  const { items, loading, error, reload } = useAsyncList<PurchaseOrderListItem>(
    () => purchaseOrderRepository.list(),
    (a, b) => a.id === b.id,
  );
  const [open, setOpen] = useState<Set<string>>(new Set());

  // ---- switchers --------------------------------------------------------------------------------
  const companyOptions = useMemo(() => buildFolders(items).map((f) => ({ key: f.key, name: f.name, count: f.count })), [items]);
  const yearOptions = useMemo(() => sortFyDesc(Array.from(new Set(items.map(poFy)))), [items]);

  function setFilter(key: 'company' | 'fy', value: string) {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(key); else next.set(key, value);
    next.delete('highlight');
    setParams(next, { replace: true });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((p) =>
      (companyFilter === 'all' || companyKey(p) === companyFilter) &&
      (yearFilter === 'all' || poFy(p) === yearFilter) &&
      (!q || p.po_number.toLowerCase().includes(q) || p.vendor_name.toLowerCase().includes(q) || (p.qt_ref_no ?? '').toLowerCase().includes(q)));
  }, [items, companyFilter, yearFilter, query]);
  const folders = useMemo(() => buildFolders(filtered), [filtered]);
  const grandTotal = filtered.reduce((s, p) => s + p.total_with_gst, 0);

  // Folders open themselves when a switcher or the search narrows the view.
  useEffect(() => {
    if (loading) return;
    const next = new Set<string>();
    const narrowed = companyFilter !== 'all' || yearFilter !== 'all' || highlight > 0 || query.trim() !== '';
    if (narrowed) {
      for (const f of folders) {
        next.add(`c:${f.key}`);
        for (const y of f.years) next.add(`y:${f.key}:${y.fy}`);
      }
    }
    setOpen(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, companyFilter, yearFilter, highlight, query, items.length]);

  const toggle = (key: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const expandAll = () => setOpen(new Set(folders.flatMap((f) => [`c:${f.key}`, ...f.years.map((y) => `y:${f.key}:${y.fy}`)])));
  const collapseAll = () => setOpen(new Set());

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle
          title="Purchase Orders"
          subtitle="Folders by company, then by financial year"
          icon={<ClipboardList className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block w-56">
                <SearchField value={query} onChange={setQuery} placeholder="Search PO no. or company…" />
              </div>
              {canCreate && (
                <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/purchase-order/new')}>
                  New PO
                </Button>
              )}
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search PO no. or company…" />
        </div>

        {/* the two master switchers */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <SearchSelect
              id="po-switch-company"
              label="Switch by Company"
              value={companyFilter === 'all' ? '' : companyFilter}
              onChange={(v) => setFilter('company', v || 'all')}
              options={companyOptions.map((c) => ({ value: c.key, label: c.name, hint: `${c.count} order${c.count === 1 ? '' : 's'}` }))}
              placeholder="All companies — type to search…"
              recents
            />
          </div>
          <div>
            <label htmlFor="po-switch-year" className="mb-1.5 block text-xs font-medium text-ink-600">Switch by Year</label>
            <select id="po-switch-year" value={yearFilter} onChange={(e) => setFilter('fy', e.target.value)} className={selectCls}>
              <option value="all">All years</option>
              {yearOptions.map((fy) => <option key={fy} value={fy}>{fy}{fy === currentFy() ? ' (current)' : ''}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
          <p>{filtered.length} purchase order{filtered.length === 1 ? '' : 's'} · total with GST {formatCurrency(grandTotal)}</p>
          <div className="flex items-center gap-3">
            <button className="font-medium text-steel-600 hover:text-navy-700" onClick={expandAll}>Expand all</button>
            <button className="font-medium text-steel-600 hover:text-navy-700" onClick={collapseAll}>Collapse all</button>
          </div>
        </div>
      </Card>

      {error ? (
        <ErrorState message="Couldn't reach get_pos.php. Make sure the purchase order files are deployed alongside the other PHP endpoints." onRetry={reload} />
      ) : loading ? (
        <Card className="p-2"><div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <ShimmerRow key={i} />)}</div></Card>
      ) : folders.length === 0 ? (
        <Card>
          <EmptyState
            title={items.length === 0 ? 'No purchase orders yet' : 'Nothing in this company / year'}
            description={items.length === 0 ? 'Create the first one — it will be filed under its company and financial year.' : 'Try switching the company or the year, or clear the search.'}
            action={canCreate ? { label: 'New Purchase Order', onClick: () => navigate('/purchase-order/new') } : undefined}
          />
        </Card>
      ) : (
        <div className="space-y-3" role="tree" aria-label="Purchase order folders">
          {folders.map((f) => {
            const cKey = `c:${f.key}`;
            const cOpen = open.has(cKey);
            return (
              <Card key={f.key} className="overflow-hidden">
                <button
                  className="flex w-full min-w-0 items-center gap-3 px-4 py-3.5 text-left hover:bg-ink-50"
                  onClick={() => toggle(cKey)}
                  aria-expanded={cOpen}
                  role="treeitem"
                  aria-selected={cOpen}
                >
                  {cOpen ? <FolderOpen className="h-5 w-5 shrink-0 text-warning-600" /> : <Folder className="h-5 w-5 shrink-0 text-warning-600" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-900">{f.name}</span>
                    <span className="block text-xs text-ink-500">{f.count} purchase order{f.count === 1 ? '' : 's'} · {f.years.length} year folder{f.years.length === 1 ? '' : 's'}</span>
                  </span>
                  <span className="text-sm font-bold tabular-nums text-navy-800">{formatCurrency(f.total)}</span>
                  {cOpen ? <ChevronDown className="h-4 w-4 text-ink-400" /> : <ChevronRight className="h-4 w-4 text-ink-400" />}
                </button>

                {cOpen && (
                  <div className="space-y-2 border-t border-ink-100 bg-ink-50/50 p-3" role="group">
                    {f.years.map((y) => {
                      const yKey = `y:${f.key}:${y.fy}`;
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
                            <span className="text-xs text-ink-500">{y.items.length} PO{y.items.length === 1 ? '' : 's'}</span>
                            <span className="w-28 text-right text-sm font-semibold tabular-nums text-ink-800">{formatCurrency(y.total)}</span>
                            {yOpen ? <ChevronDown className="h-4 w-4 text-ink-400" /> : <ChevronRight className="h-4 w-4 text-ink-400" />}
                          </button>
                          {yOpen && (
                            <ul className="divide-y divide-ink-100 border-t border-ink-100" role="group">
                              {y.items.map((po) => (
                                <li key={po.id} role="treeitem" aria-selected={po.id === highlight}
                                  className={`flex items-center gap-3 px-3.5 py-2.5 ${po.id === highlight ? 'bg-success-50' : ''}`}>
                                  <button className="min-w-0 flex-1 text-left" onClick={() => navigate(`/purchase-order/${po.id}`)}>
                                    <p className="truncate text-sm font-semibold text-ink-900">PO {po.po_number}</p>
                                    <p className="truncate text-xs text-ink-500">{formatDate(po.po_date)}{po.qt_ref_no ? ` · Qt. Ref ${po.qt_ref_no}` : ''}</p>
                                  </button>
                                  <p className="text-sm font-bold tabular-nums text-navy-800">{formatCurrency(po.total_with_gst)}</p>
                                  {canDownload && <IconBtn label="Download PDF" onClick={() => window.open(purchaseOrderRepository.pdfUrl(po.id), '_blank')}><FileText className="h-4 w-4" /></IconBtn>}
                                  {canDownload && <IconBtn label="Download Word" onClick={() => window.open(purchaseOrderRepository.docxUrl(po.id), '_blank')}><FileType2 className="h-4 w-4" /></IconBtn>}
                                  <IconBtn label={canEdit ? 'Edit' : 'View'} onClick={() => navigate(canEdit ? `/purchase-order/${po.id}/edit` : `/purchase-order/${po.id}`)}>{canEdit ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-4 w-4" />}</IconBtn>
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
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-400 transition-colors hover:bg-ink-100 hover:text-navy-700"
    >
      {children}
    </button>
  );
}
