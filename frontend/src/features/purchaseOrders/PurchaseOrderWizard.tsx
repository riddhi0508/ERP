import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import { Card } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { LoadingOverlay } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { companyRepository, purchaseOrderRepository } from '@/repositories';
import { financialYearShort } from '@/utils/quotationNo';
import { formatNumber } from '@/utils/format';
import type { Company } from '@/models';
import { AutoComplete } from '@/shared/ui/AutoComplete';
import { focusNav, onGridKeyDown } from '@/shared/keyboard/gridNav';

// "New PO" — a 3-card wizard (keyboard-first).
//
//   Card 1  Company (type-ahead, Enter = take the first match, address auto-fills) · QT. Ref. No. · QT. Date
//   Card 2  Items: Description → Qty → Unit → Rate (Enter walks along; Enter on Rate adds a row;
//           Enter on an empty Description jumps to Back / Next) · Subtotal · GST 18 % · Grand Total
//   Card 3  Payment Terms · Delivery Terms → Create
//
// Keyboard (all cards): Enter = next field · ←/→/↑/↓ = move between fields (see gridNav.ts) ·
// Ctrl+Delete on an item row = remove that row.
// All wizard state lives in this component, so Back / Next never loses what was typed.

const GST_PERCENT = 18;
const STEPS = ['Company & reference', 'Items', 'Terms'] as const;
const UNIT_OPTIONS = ['Nos', 'Kg', 'Gm', 'Mtr', 'Sq. Mtr', 'Ltr', 'Set', 'Pcs', 'Pair', 'Box', 'Roll', 'Bag'];

interface ItemRow { key: string; description: string; qty: string; unit: string; rate: string }

let rowSeq = 0;
const newRow = (): ItemRow => ({ key: `row-${++rowSeq}`, description: '', qty: '', unit: '', rate: '' });
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const rs = (n: number) => `Rs. ${formatNumber(n, Number.isInteger(round2(n)) ? 0 : 2)}`;

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Partial, case-insensitive match on every typed word; names starting with the text come first. */
function matchCompanies(list: Company[], text: string): Company[] {
  const tokens = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return list
    .map((c) => {
      const name = c.company_name.toLowerCase();
      if (!tokens.every((t) => name.includes(t))) return null;
      const rank = name.startsWith(tokens[0]) ? 0 : name.split(/[\s.,&()-]+/).some((w) => w.startsWith(tokens[0])) ? 1 : 2;
      return { c, rank };
    })
    .filter((x): x is { c: Company; rank: number } => x !== null)
    .sort((a, b) => a.rank - b.rank || a.c.company_name.localeCompare(b.c.company_name))
    .map((x) => x.c);
}

/** Address block for the M/s. section: stored address, then "location - pincode" if not already in it. */
function addressOf(c: Company): string {
  const address = (c.company_address ?? '').trim();
  const tail = [c.location, c.pincode].map((s) => (s ?? '').trim()).filter(Boolean);
  const extra = tail.filter((t) => !address.toLowerCase().includes(t.toLowerCase())).join(' - ');
  return [address, extra].filter(Boolean).join('\n');
}

const fieldCls =
  'w-full h-11 rounded-2xl bg-white border border-ink-200 px-3.5 text-sm text-ink-900 placeholder:text-ink-400 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';
const cellCls =
  'w-full h-10 rounded-lg bg-transparent border border-transparent px-2 text-sm text-ink-900 outline-none hover:border-ink-200 focus:border-steel-400 focus:bg-white focus:ring-2 focus:ring-teal-500/20';

export function PurchaseOrderWizard() {
  const navigate = useNavigate();
  const toast = useToast();
  const { promptEmail } = useDocumentEmail();
  const ids = useId();

  // ---- wizard state ------------------------------------------------------------------
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [poNumber, setPoNumber] = useState(`RAJ/${financialYearShort()}/…`);

  // card 1
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companiesFailed, setCompaniesFailed] = useState(false);
  const [companyText, setCompanyText] = useState('');
  const [company, setCompany] = useState<Company | null>(null); // the selected database company
  const [address, setAddress] = useState('');
  const [qtRefNo, setQtRefNo] = useState('');
  const [qtDate, setQtDate] = useState('');
  // card 2
  const [rows, setRows] = useState<ItemRow[]>([newRow()]);
  // card 3
  const [paymentTerms, setPaymentTerms] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState('');

  // ---- focus management ----------------------------------------------------------------
  const cardRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ row: number; col: number } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const goto = (row: number, col: number) => focusNav(cardRef.current, row, col);
  const focusAfterRender = (row: number, col: number) => { pendingFocus.current = { row, col }; setFocusTick((t) => t + 1); };

  // each card opens with its first field focused
  // (a layout effect, so the field is focused before the first paint — nothing typed right away is lost)
  useLayoutEffect(() => {
    goto(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // focus requested by a row operation (new row, removed row) once React has rendered it
  useLayoutEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    pendingFocus.current = null;
    goto(p.row, p.col);
  }, [focusTick, rows.length]);

  // ---- data -----------------------------------------------------------------------------
  useEffect(() => {
    let alive = true;
    companyRepository.list().then((l) => alive && setCompanies(l)).catch(() => alive && setCompaniesFailed(true));
    purchaseOrderRepository.nextNumber().then((n) => alive && setPoNumber(n)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const suggestions = useMemo(() => matchCompanies(companies, companyText), [companies, companyText]);
  const unitSuggestions = (text: string) => {
    const t = text.trim().toLowerCase();
    return t ? UNIT_OPTIONS.filter((u) => u.toLowerCase().includes(t)).sort((a, b) =>
      Number(b.toLowerCase().startsWith(t)) - Number(a.toLowerCase().startsWith(t))) : [];
  };

  const amounts = useMemo(() => rows.map((r) => round2(num(r.qty) * num(r.rate))), [rows]);
  const subtotal = useMemo(() => round2(amounts.reduce((a, b) => a + b, 0)), [amounts]);
  const gst = round2((subtotal * GST_PERCENT) / 100);
  const grandTotal = round2(subtotal + gst);

  // ---- row operations -----------------------------------------------------------------
  const patchRow = (key: string, patch: Partial<ItemRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setError('');
  };
  function addRowAfterLast() {
    setRows((prev) => [...prev, newRow()]);
    focusAfterRender(rows.length, 0); // Description of the new row
  }
  function removeRow(index: number) {
    setRows((prev) => (prev.length <= 1 ? [newRow()] : prev.filter((_, i) => i !== index)));
    focusAfterRender(Math.max(0, Math.min(index, rows.length - 2)), 0);
  }

  // ---- keyboard handlers --------------------------------------------------------------
  /** Enter → move focus to (row, col). */
  const enterTo = (row: number, col: number) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    goto(row, col);
  };

  /** Keys shared by the item-row inputs: Ctrl+Delete removes the row. */
  const rowKeys = (index: number) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Delete' && e.ctrlKey) { e.preventDefault(); removeRow(index); }
  };

  const buttonsRow = rows.length; // card 2: the Back / Next row sits under the last item row

  function onDescriptionKey(index: number, e: KeyboardEvent<HTMLInputElement>) {
    rowKeys(index)(e);
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.currentTarget.value.trim() === '') goto(buttonsRow, 0); // nothing typed → leave the table for Back / Next
    else goto(index, 1);                                           // → Qty
  }
  function onRateKey(index: number, e: KeyboardEvent<HTMLInputElement>) {
    rowKeys(index)(e);
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (rows[index].description.trim() === '') goto(buttonsRow, 0);
    else if (index === rows.length - 1) addRowAfterLast();         // last row → new row, focus its Description
    else goto(index + 1, 0);                                        // otherwise the next row's Description
  }

  // ---- navigation between cards -------------------------------------------------------
  function next() {
    if (step === 1) {
      if (!companyText.trim()) { setError('Enter the company name.'); goto(0, 0); return; }
      setError(''); setStep(2);
    } else if (step === 2) {
      const filled = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.description.trim());
      if (filled.length === 0) { setError('Add at least one item with a description.'); goto(0, 0); return; }
      const bad = filled.find(({ r }) => num(r.qty) === 0 || num(r.rate) === 0);
      if (bad) { setError(`Enter a quantity and a rate for item ${bad.i + 1}.`); goto(bad.i, num(bad.r.qty) === 0 ? 1 : 3); return; }
      setError(''); setStep(3);
    }
  }
  function back() { setError(''); setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s)); }

  async function create() {
    const items = rows
      .filter((r) => r.description.trim())
      .map((r) => ({ description: r.description.trim(), qty: num(r.qty), unit: r.unit.trim(), rate: num(r.rate) }));
    setSaving(true);
    try {
      const res = await purchaseOrderRepository.save({
        company_id: company?.company_id,
        po_date: todayIso(),
        qt_ref_no: qtRefNo.trim(),
        qt_ref_date: qtDate,
        vendor_text: [companyText.trim(), address.trim()].filter(Boolean).join('\n'),
        payment_terms: paymentTerms.trim(),
        delivery: deliveryTerms.trim(),
        items,
      });
      toast.notify(`Purchase order created — ${res.po_number}`);
      promptEmail('po', res.id);   // opens the shared, pre-filled e-mail card (only if this person may e-mail POs)
      navigate(`/purchase-order/${res.id}`, { replace: true });
    } catch (e) {
      toast.notify(`Failed to create: ${e instanceof Error ? e.message : 'Unknown error'}`, 'error');
      setSaving(false);
    }
  }

  // ---- company selection ----------------------------------------------------------------
  function selectCompany(c: Company) {
    setCompany(c);
    setCompanyText(c.company_name);
    setAddress(addressOf(c)); // auto-populate the address
    setError('');
  }

  // ---- render -----------------------------------------------------------------------------
  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-fade-in pb-8">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/purchase-orders')}
          className="grid place-items-center h-10 w-10 rounded-xl bg-white border border-ink-200 text-ink-600 hover:bg-ink-50 transition-colors"
          aria-label="Back to purchase orders"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-ink-900">New Purchase Order</h2>
          <p className="text-xs text-ink-500">PO number {poNumber} — confirmed when you create it</p>
        </div>
      </div>

      {/* Stepper */}
      <ol className="flex items-center gap-2" aria-label="Progress">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const done = n < step;
          const current = n === step;
          return (
            <li key={label} className="flex flex-1 items-center gap-2" aria-current={current ? 'step' : undefined}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors ${
                done ? 'bg-success-600 text-white' : current ? 'bg-navy-700 text-white' : 'bg-ink-100 text-ink-500'}`}>
                {done ? <Check className="h-4 w-4" /> : n}
              </span>
              <span className={`hidden sm:block text-sm ${current ? 'font-semibold text-ink-900' : 'text-ink-500'}`}>{label}</span>
              {n < STEPS.length && <span className={`h-px flex-1 ${done ? 'bg-success-500' : 'bg-ink-200'}`} />}
            </li>
          );
        })}
      </ol>

      <LoadingOverlay visible={saving} label="Creating purchase order…" />

      <Card className="p-5 sm:p-6">
        <div ref={cardRef} onKeyDown={onGridKeyDown} role="group" aria-label={`Step ${step} of 3: ${STEPS[step - 1]}`} key={step}>

          {/* ================= CARD 1 ================= */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <label htmlFor={`${ids}-company`} className="mb-1.5 block text-xs font-medium text-ink-600">Company Name (M/s.)</label>
                <AutoComplete
                  value={companyText}
                  onValueChange={(v) => {
                    setCompanyText(v);
                    setError('');
                    if (company && v !== company.company_name) setCompany(null); // typed over the selection
                  }}
                  items={suggestions}
                  getKey={(c) => c.company_id}
                  getLabel={(c) => c.company_name}
                  renderItem={(c) => (
                    <span className="block">
                      <span className="block font-medium">{c.company_name}</span>
                      <span className="block truncate text-xs text-ink-500">{[c.location, c.pincode].filter(Boolean).join(' - ')}</span>
                    </span>
                  )}
                  onSelect={selectCompany}
                  onAdvance={() => goto(2, 0)}
                  navRow={0}
                  navCol={0}
                  ariaLabel="Company name"
                  placeholder="Start typing, e.g. “raj”"
                  inputClassName={fieldCls}
                />
                {companiesFailed && (
                  <p className="mt-1.5 text-xs text-warning-700">Couldn’t load the company list — you can still type the company name and address by hand.</p>
                )}
                {!companiesFailed && companyText.trim() && !company && suggestions.length === 0 && (
                  <p className="mt-1.5 text-xs text-ink-500">No saved company matches — it will be used as typed.</p>
                )}
              </div>

              <div>
                <label htmlFor={`${ids}-address`} className="mb-1.5 block text-xs font-medium text-ink-600">
                  Address {company ? <span className="font-normal text-success-700">· filled from {company.company_name}</span> : null}
                </label>
                <textarea
                  id={`${ids}-address`}
                  rows={4}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  data-nav-row={1}
                  data-nav-col={0}
                  placeholder="Filled automatically when you pick a company"
                  className={`${fieldCls} h-auto resize-y py-2.5`}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${ids}-qtref`} className="mb-1.5 block text-xs font-medium text-ink-600">QT. Ref. No.</label>
                  <input
                    id={`${ids}-qtref`}
                    value={qtRefNo}
                    onChange={(e) => setQtRefNo(e.target.value)}
                    onKeyDown={enterTo(2, 1)}
                    data-nav-row={2}
                    data-nav-col={0}
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label htmlFor={`${ids}-qtdate`} className="mb-1.5 block text-xs font-medium text-ink-600">QT. Date</label>
                  <input
                    id={`${ids}-qtdate`}
                    type="date"
                    value={qtDate}
                    onChange={(e) => setQtDate(e.target.value)}
                    onKeyDown={enterTo(3, 0)}
                    data-nav-row={2}
                    data-nav-col={1}
                    className={fieldCls}
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={next} data-nav-row={3} data-nav-col={0}>Next</Button>
              </div>
            </div>
          )}

          {/* ================= CARD 2 ================= */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] table-fixed border-collapse text-sm">
                  <caption className="sr-only">Items — Enter moves across a row, Enter on Rate adds a row, Ctrl+Delete removes a row</caption>
                  <colgroup>
                    <col style={{ width: '5%' }} /><col style={{ width: '37%' }} /><col style={{ width: '10%' }} />
                    <col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '15%' }} /><col style={{ width: '5%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-ink-200 text-left text-xs font-semibold text-ink-600">
                      <th scope="col" className="px-2 py-2 text-center">Sr.</th>
                      <th scope="col" className="px-2 py-2">Description of Goods</th>
                      <th scope="col" className="px-2 py-2">Qty</th>
                      <th scope="col" className="px-2 py-2">Unit</th>
                      <th scope="col" className="px-2 py-2">Rate</th>
                      <th scope="col" className="px-2 py-2 text-right">Amount</th>
                      <th scope="col" className="px-2 py-2"><span className="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.key} className="border-b border-ink-100">
                        <td className="px-2 text-center text-ink-500">{i + 1}</td>
                        <td className="px-1 py-1">
                          <input
                            value={r.description}
                            onChange={(e) => patchRow(r.key, { description: e.target.value })}
                            onKeyDown={(e) => onDescriptionKey(i, e)}
                            data-nav-row={i}
                            data-nav-col={0}
                            aria-label={`Description of goods, item ${i + 1}`}
                            className={cellCls}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={r.qty}
                            onChange={(e) => patchRow(r.key, { qty: e.target.value })}
                            onKeyDown={(e) => { rowKeys(i)(e); enterTo(i, 2)(e); }}
                            data-nav-row={i}
                            data-nav-col={1}
                            aria-label={`Quantity, item ${i + 1}`}
                            className={`${cellCls} text-right`}
                          />
                        </td>
                        <td className="px-1 py-1" onKeyDown={rowKeys(i)}>
                          <AutoComplete
                            value={r.unit}
                            onValueChange={(v) => patchRow(r.key, { unit: v })}
                            items={unitSuggestions(r.unit)}
                            getKey={(u) => u}
                            getLabel={(u) => u}
                            onSelect={(u) => patchRow(r.key, { unit: u })}
                            onAdvance={() => goto(i, 3)}
                            navRow={i}
                            navCol={2}
                            ariaLabel={`Unit, item ${i + 1}`}
                            placeholder="Kg, Nos…"
                            inputClassName={cellCls}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={r.rate}
                            onChange={(e) => patchRow(r.key, { rate: e.target.value })}
                            onKeyDown={(e) => onRateKey(i, e)}
                            data-nav-row={i}
                            data-nav-col={3}
                            aria-label={`Rate, item ${i + 1}`}
                            className={`${cellCls} text-right`}
                          />
                        </td>
                        <td className="px-2 text-right tabular-nums font-medium text-ink-800" aria-label={`Amount, item ${i + 1}`}>
                          {amounts[i] > 0 ? rs(amounts[i]) : '—'}
                        </td>
                        <td className="px-1 text-center">
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => removeRow(i)}
                            aria-label={`Remove item ${i + 1}`}
                            className="p-1.5 text-ink-300 hover:text-danger-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={5} className="px-2 pt-3 text-right text-ink-600">Subtotal</td>
                      <td className="px-2 pt-3 text-right tabular-nums font-medium">{rs(subtotal)}</td><td />
                    </tr>
                    <tr>
                      <td colSpan={5} className="px-2 pt-1 text-right text-ink-600">GST ({GST_PERCENT}%)</td>
                      <td className="px-2 pt-1 text-right tabular-nums font-medium">{rs(gst)}</td><td />
                    </tr>
                    <tr className="text-base">
                      <td colSpan={5} className="px-2 pt-2 text-right font-bold text-ink-900">Grand Total</td>
                      <td className="px-2 pt-2 text-right tabular-nums font-bold text-navy-800" aria-live="polite">{rs(grandTotal)}</td><td />
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div>
                <Button type="button" variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={addRowAfterLast} tabIndex={-1}>
                  Add item
                </Button>
              </div>

              <div className="flex justify-between pt-1">
                <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={back} data-nav-row={buttonsRow} data-nav-col={0}>Back</Button>
                <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={next} data-nav-row={buttonsRow} data-nav-col={1}>Next</Button>
              </div>
            </div>
          )}

          {/* ================= CARD 3 ================= */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <label htmlFor={`${ids}-pay`} className="mb-1.5 block text-xs font-medium text-ink-600">Payment Terms</label>
                <input
                  id={`${ids}-pay`}
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  onKeyDown={enterTo(1, 0)}
                  data-nav-row={0}
                  data-nav-col={0}
                  placeholder="e.g. 30 days after delivery"
                  className={fieldCls}
                />
              </div>
              <div>
                <label htmlFor={`${ids}-del`} className="mb-1.5 block text-xs font-medium text-ink-600">Delivery Terms</label>
                <input
                  id={`${ids}-del`}
                  value={deliveryTerms}
                  onChange={(e) => setDeliveryTerms(e.target.value)}
                  onKeyDown={enterTo(2, 1)}
                  data-nav-row={1}
                  data-nav-col={0}
                  placeholder="e.g. 2-3 days"
                  className={fieldCls}
                />
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl bg-ink-50 p-4 text-sm sm:grid-cols-4">
                <div><dt className="text-xs text-ink-500">Company</dt><dd className="truncate font-medium text-ink-900">{companyText.trim()}</dd></div>
                <div><dt className="text-xs text-ink-500">QT. Ref. No.</dt><dd className="font-medium text-ink-900">{qtRefNo.trim() || '—'}</dd></div>
                <div><dt className="text-xs text-ink-500">Items</dt><dd className="font-medium text-ink-900">{rows.filter((r) => r.description.trim()).length}</dd></div>
                <div><dt className="text-xs text-ink-500">Grand Total</dt><dd className="font-bold text-navy-800 tabular-nums">{rs(grandTotal)}</dd></div>
              </dl>

              <div className="flex justify-between pt-1">
                <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={back} data-nav-row={2} data-nav-col={0}>Back</Button>
                <Button leftIcon={<Check className="h-4 w-4" />} onClick={create} data-nav-row={2} data-nav-col={1}>Create</Button>
              </div>
            </div>
          )}

          <p role="alert" className={`mt-4 text-sm text-danger-600 ${error ? '' : 'sr-only'}`}>{error}</p>
        </div>
      </Card>

      <p className="text-center text-2xs text-ink-400">
        Enter → next field · Arrow keys move between fields · Enter on Rate adds a row · Ctrl+Delete removes a row
      </p>
    </div>
  );
}
