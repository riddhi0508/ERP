import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { SearchSelect } from '@/widgets/SearchSelect';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { ConfirmDialog } from '@/widgets/ConfirmDialog';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAsyncList } from '@/features/pricing/useAsyncList';
import { companyRepository, ledgerRepository } from '@/repositories';
import { currentFy, fyOfIso, sortFyDesc, todayIso } from '@/shared/fy';
import { formatCurrency, formatDate } from '@/utils/format';
import type { Company, CompanyLedger, LedgerRow } from '@/models';

// Company ledger — one company, one financial year at a time.
//
//   Debit  = invoice value of each PI          Credit = advance on the PI + receipts added here
//   Balance = Debit − Credit    ("Dr" = the company owes us, "Cr" = we hold their money)
//
// It renews itself every 1 April: the opening balance of a year is simply the closing balance of
// everything before it (computed by get_company_ledger.php), so there is nothing to close or copy at year
// end — pick the new year in the switcher and it is already there, carrying the old balance forward.

const selectCls =
  'h-11 w-full rounded-2xl border border-ink-200 bg-white px-3.5 text-sm text-ink-900 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';
const inputCls =
  'h-10 w-full rounded-xl border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

/** 12,345 Dr / 12,345 Cr / 0 */
function drCr(value: number): string {
  if (Math.abs(value) < 0.005) return formatCurrency(0);
  return `${formatCurrency(Math.abs(value))} ${value > 0 ? 'Dr' : 'Cr'}`;
}

const previousFy = (fy: string) => {
  const start = Number(fy.slice(0, 4)) - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
};

export function LedgerPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  // the Total debit / Total credit tiles filter the rows below (opening and closing lines always stay)
  const [side, setSide] = useState<'all' | 'debit' | 'credit'>('all');
  const companyId = Number(params.get('company')) || 0;
  const fy = params.get('fy') ?? currentFy();

  const { items: companies, loading: companiesLoading } = useAsyncList<Company>(
    () => companyRepository.list(),
    (a, b) => a.company_id === b.company_id,
  );

  const [ledger, setLedger] = useState<CompanyLedger | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const { can } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<LedgerRow | null>(null);
  const [form, setForm] = useState({ date: todayIso(), direction: 'credit' as 'credit' | 'debit', amount: '', reference: '', narration: '' });

  const load = useCallback(() => {
    if (!companyId) { setLedger(null); return; }
    setLoading(true);
    setFailed(false);
    ledgerRepository.get(companyId, fy)
      .then(setLedger)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [companyId, fy]);
  useEffect(load, [load]);

  const setParam = (key: 'company' | 'fy', value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === 'company') next.set('fy', fy); // keep the year while switching company
    setParams(next, { replace: true });
  };

  async function addEntry(e: FormEvent) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(amount > 0)) { toast.notify('Enter an amount greater than zero', 'error'); return; }
    setSaving(true);
    try {
      await ledgerRepository.addEntry({
        company_id: companyId, entry_date: form.date, direction: form.direction, amount,
        reference: form.reference.trim(), narration: form.narration.trim(),
      });
      toast.notify(form.direction === 'credit' ? 'Receipt added' : 'Debit adjustment added');
      setForm((f) => ({ ...f, amount: '', reference: '', narration: '' }));
      const entryFy = fyOfIso(form.date);
      if (entryFy !== fy) setParam('fy', entryFy); // show the year the entry belongs to
      else load();
    } catch (err) {
      toast.notify(`Failed to add: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    try {
      await ledgerRepository.removeEntry(toDelete.ref_id);
      toast.notify('Entry deleted');
      setToDelete(null);
      load();
    } catch (err) {
      toast.notify(`Failed to delete: ${err instanceof Error ? err.message : 'Unknown error'}`, 'error');
    }
  }

  const years = sortFyDesc(Array.from(new Set([currentFy(), fy, ...(ledger?.years ?? [])])));

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle title="Company Ledger" subtitle="Invoices, advances and receipts — a fresh year starts every 1 April, carrying the balance forward" icon={<BookOpen className="h-5 w-5" />} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <SearchSelect
              id="ledger-company"
              label="Switch by Company"
              value={companyId ? String(companyId) : ''}
              onChange={(v) => { if (v) setParam('company', v); }}
              options={companies.map((c) => ({ value: String(c.company_id), label: c.company_name }))}
              placeholder="Type to search company…"
              disabled={companiesLoading}
              clearable={false}
              recents
            />
          </div>
          <div>
            <label htmlFor="ledger-year" className="mb-1.5 block text-xs font-medium text-ink-600">Switch by Year</label>
            <select id="ledger-year" value={fy} onChange={(e) => setParam('fy', e.target.value)} className={selectCls}>
              {years.map((y) => <option key={y} value={y}>{y}{y === currentFy() ? ' (current)' : ''}</option>)}
            </select>
          </div>
        </div>
      </Card>

      {!companyId ? (
        <Card><EmptyState title="Choose a company" description="Pick a company above to see its ledger for the financial year." /></Card>
      ) : failed ? (
        <ErrorState message="Couldn't load the ledger. Make sure get_company_ledger.php is deployed with the other PHP endpoints." onRetry={load} />
      ) : loading || !ledger ? (
        <Card className="p-2"><div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <ShimmerRow key={i} />)}</div></Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Opening balance${ledger.opening_balance !== 0 ? ` (from ${previousFy(ledger.fy)})` : ''}`} value={drCr(ledger.opening_balance)} />
            <Stat label="Total debit" value={formatCurrency(ledger.total_debit)} onClick={() => setSide((s) => (s === 'debit' ? 'all' : 'debit'))} active={side === 'debit'} />
            <Stat label="Total credit" value={formatCurrency(ledger.total_credit)} onClick={() => setSide((s) => (s === 'credit' ? 'all' : 'credit'))} active={side === 'credit'} />
            <Stat label={`Closing balance ${ledger.fy}`} value={drCr(ledger.closing_balance)} strong onClick={() => setSide('all')} active={side === 'all'} />
          </div>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink-900">{ledger.company.company_name}</p>
                <p className="text-xs text-ink-500">{ledger.company.gst_number ? `GST ${ledger.company.gst_number} · ` : ''}Financial year {ledger.fy} ({formatDate(ledger.fy_start)} – {formatDate(ledger.fy_end)})</p>
              </div>
              {can('company_ledger.add_entry') && (
                <Button size="sm" variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowForm((v) => !v)} aria-expanded={showForm}>
                  Add receipt / adjustment
                </Button>
              )}
            </div>

            {showForm && (
              <form onSubmit={addEntry} className="grid gap-3 border-b border-ink-100 bg-ink-50/60 p-4 sm:grid-cols-6">
                <div className="sm:col-span-1">
                  <label htmlFor="le-date" className="mb-1 block text-xs font-medium text-ink-600">Date</label>
                  <input id="le-date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="le-type" className="mb-1 block text-xs font-medium text-ink-600">Type</label>
                  <select id="le-type" value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as 'credit' | 'debit' })} className={inputCls}>
                    <option value="credit">Payment received</option>
                    <option value="debit">Debit adjustment</option>
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="le-amount" className="mb-1 block text-xs font-medium text-ink-600">Amount</label>
                  <input id="le-amount" type="number" min="0" step="any" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${inputCls} text-right`} />
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="le-ref" className="mb-1 block text-xs font-medium text-ink-600">Reference</label>
                  <input id="le-ref" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="UTR / cheque no." className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="le-nar" className="mb-1 block text-xs font-medium text-ink-600">Narration</label>
                  <div className="flex gap-2">
                    <input id="le-nar" value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} className={inputCls} />
                    <Button type="submit" loading={saving}>Add</Button>
                  </div>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-ink-200 text-left text-xs font-semibold text-ink-600">
                    <th scope="col" className="px-4 py-2.5">Date</th>
                    <th scope="col" className="px-2 py-2.5">Particulars</th>
                    <th scope="col" className="px-2 py-2.5">Reference</th>
                    <th scope="col" className="px-2 py-2.5 text-right">Debit</th>
                    <th scope="col" className="px-2 py-2.5 text-right">Credit</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Balance</th>
                    <th scope="col" className="w-10 px-2 py-2.5"><span className="sr-only">Delete</span></th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-ink-100 bg-ink-50/50 text-ink-600">
                    <td className="px-4 py-2.5">{formatDate(ledger.fy_start)}</td>
                    <td className="px-2 py-2.5 font-medium" colSpan={4}>Opening balance{ledger.opening_balance !== 0 ? ` — brought forward from ${previousFy(ledger.fy)}` : ''}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">{drCr(ledger.opening_balance)}</td>
                    <td />
                  </tr>
                  {ledger.rows.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-500">No transactions in {ledger.fy} yet.</td></tr>
                  )}
                  {ledger.rows.filter((r) => side === 'all' || (side === 'debit' ? r.debit > 0 : r.credit > 0)).map((r, i) => (
                    <tr key={`${r.kind}-${r.ref_id}-${i}`} className="border-b border-ink-100">
                      <td className="whitespace-nowrap px-4 py-2.5">{formatDate(r.date)}</td>
                      <td className="px-2 py-2.5">{r.particulars}</td>
                      <td className="px-2 py-2.5 text-ink-600">{r.reference || '—'}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{r.debit > 0 ? formatCurrency(r.debit) : ''}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-success-700">{r.credit > 0 ? formatCurrency(r.credit) : ''}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">{drCr(r.balance)}</td>
                      <td className="px-2 text-center">
                        {can('company_ledger.delete_entry') && (r.kind === 'receipt' || r.kind === 'debit_adjustment') && (
                          <button type="button" onClick={() => setToDelete(r)} aria-label="Delete entry" className="p-1.5 text-ink-300 hover:text-danger-600">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-ink-50/60 font-semibold">
                    <td className="px-4 py-3" colSpan={3}>Closing balance — {ledger.fy}</td>
                    <td className="px-2 py-3 text-right tabular-nums">{formatCurrency(ledger.total_debit)}</td>
                    <td className="px-2 py-3 text-right tabular-nums">{formatCurrency(ledger.total_credit)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-navy-800">{drCr(ledger.closing_balance)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
          <p className="text-center text-xs text-ink-400">
            Invoices and PI advances come from the proforma invoices; receipts and adjustments are entered here. PBG is a retention held by the customer, so it is not a ledger entry.
          </p>
          <div className="text-center">
            <button className="text-xs font-medium text-steel-600 hover:text-navy-700" onClick={() => navigate(`/proforma-invoices?company=${companyId}`)}>
              View this company's invoices as folders
            </button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this ledger entry?"
        description={toDelete ? `${toDelete.particulars} — ${formatCurrency(toDelete.debit || toDelete.credit)} on ${formatDate(toDelete.date)}.` : ''}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function Stat({ label, value, strong, onClick, active }: { label: string; value: string; strong?: boolean; onClick?: () => void; active?: boolean }) {
  const Wrap = onClick ? 'button' : 'div';
  return (
    <Wrap type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick ? active : undefined} className={`card-base p-4 text-left w-full ${onClick ? 'cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md' : ''} ${active ? 'ring-2 ring-navy-600 bg-navy-50/40' : ''}`}>
      <p className="text-xs text-ink-500">{label}</p>
      <p className={`mt-1 tabular-nums ${strong ? 'text-xl font-bold text-navy-800' : 'text-lg font-semibold text-ink-900'}`}>{value}</p>
    </Wrap>
  );
}
