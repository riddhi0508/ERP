import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Eye } from 'lucide-react';
import { Card } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { LoadingOverlay } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { PiDocument } from '@/features/documents/PiDocument';
import { PreviewOverlay } from '@/features/documents/PreviewOverlay';
import { companyRepository, proformaInvoiceRepository } from '@/repositories';
import type { Company, GstMode, PbgPercent } from '@/models';
import { AutoComplete } from '@/shared/ui/AutoComplete';
import { focusNav, onGridKeyDown } from '@/shared/keyboard/gridNav';
import { ItemsTable, itemsSubtotal, newItemRow, type ItemRow } from '@/shared/items/ItemsTable';
import { companyAddress, matchCompanies } from '@/shared/companySearch';
import { rs, toNum } from '@/shared/money';
import { todayIso } from '@/shared/fy';
import { computePi, GST_PERCENT } from './piMath';
import { detectGstMode } from './gstState';

// Proforma Invoice wizard — 3 keyboard-first cards.
//
//  Card 1  Company (type-ahead; address + saved GST number load on selection) · tax treatment
//          (inside / outside Gujarat — detected, can be changed) · PO number · PO date ·
//          PI number + PI date (automatic)
//  Card 2  Items table, then the financial summary:
//          Material Value → GST (IGST 18 % | CGST 9 % + SGST 9 %) → Invoice Value → Less: Advance →
//          Balance Due → Less: PBG (5 % / 10 % of Material Value) → Net Payable
//  Card 3  Payment Terms · Delivery Terms → Create
//
// Keyboard on every card: Enter = next field · arrow keys move between fields · see shared/keyboard/gridNav.ts.
// All state lives here, so Back / Next never loses anything. The same wizard edits an existing PI
// (route /proforma-invoice/:id/edit).

const STEPS = ['Company & reference', 'Items & totals', 'Terms'] as const;

const fieldCls =
  'w-full h-11 rounded-2xl bg-white border border-ink-200 px-3.5 text-sm text-ink-900 placeholder:text-ink-400 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

export function ProformaInvoiceWizard() {
  const navigate = useNavigate();
  const toast = useToast();
  const { promptEmail } = useDocumentEmail();
  const ids = useId();
  const { id } = useParams();
  const editingId = id && Number.isFinite(Number(id)) ? Number(id) : null;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);   // card 3: the unsaved invoice shown as it will print

  // card 1
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companiesFailed, setCompaniesFailed] = useState(false);
  const [companyText, setCompanyText] = useState('');
  const [company, setCompany] = useState<Company | null>(null);
  const [gstChoice, setGstChoice] = useState<GstMode | null>(null); // the user's own pick; otherwise the detected one is used
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');
  const [piNumber, setPiNumber] = useState('…');
  const [piDate, setPiDate] = useState(todayIso());
  // card 2
  const [rows, setRows] = useState<ItemRow[]>([newItemRow()]);
  const [advance, setAdvance] = useState('');
  const [pbg, setPbg] = useState<5 | 10 | null>(null); // null = the two boxes are showing
  // card 3
  const [paymentTerms, setPaymentTerms] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState('');

  const cardRef = useRef<HTMLDivElement>(null);
  const goto = (row: number, col: number) => focusNav(cardRef.current, row, col);

  // ---- load: companies + (next number | the PI being edited) ----------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      let list: Company[] = [];
      try { list = await companyRepository.list(); if (alive) setCompanies(list); } catch { if (alive) setCompaniesFailed(true); }
      try {
        if (editingId === null) {
          const next = await proformaInvoiceRepository.nextNumber();
          if (!alive) return;
          setPiNumber(next.pi_number);
          setPiDate(next.pi_date);
        } else {
          const pi = await proformaInvoiceRepository.get(editingId);
          if (!alive) return;
          const saved = list.find((c) => c.company_id === pi.company_id);
          setCompany(saved ?? { company_id: pi.company_id, company_name: pi.company_name, company_address: pi.company_address, pincode: '', location: '', company_email: '', company_phone: '', gst_number: pi.gst_number });
          setCompanyText(pi.company_name);
          setGstChoice(pi.gst_mode);
          setPoNumber(pi.po_number);
          setPoDate(pi.po_date ? pi.po_date.slice(0, 10) : '');
          setPiNumber(pi.pi_number);
          setPiDate(pi.pi_date.slice(0, 10));
          setRows(pi.items.length
            ? pi.items.map((it) => ({ ...newItemRow(), description: it.description, qty: String(it.qty), unit: it.unit, rate: String(it.rate) }))
            : [newItemRow()]);
          setAdvance(pi.advance > 0 ? String(pi.advance) : '');
          setPbg(pi.pbg_percent === 5 || pi.pbg_percent === 10 ? pi.pbg_percent : null);
          setPaymentTerms(pi.payment_terms);
          setDeliveryTerms(pi.delivery_terms);
        }
      } catch (e) {
        if (alive) toast.notify(`Couldn't load: ${e instanceof Error ? e.message : 'unknown error'}`, 'error');
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  // each card opens with its first field focused
  // (a layout effect, so the field is focused before the first paint — nothing typed right away is lost)
  useLayoutEffect(() => {
    if (ready) goto(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, ready]);

  // ---- derived -----------------------------------------------------------------------------------
  const suggestions = useMemo(() => matchCompanies(companies, companyText), [companies, companyText]);
  const detection = useMemo(() => detectGstMode(company), [company]);
  const gstMode: GstMode | null = gstChoice ?? detection.mode;
  const material = useMemo(() => itemsSubtotal(rows), [rows]);
  const totals = computePi(material, gstMode, toNum(advance), pbg ?? 0);
  const advanceTooBig = toNum(advance) > totals.invoice + 0.005;
  const buttonsRow2 = rows.length + 2; // card 2: Back / Next sit under the PBG row

  function selectCompany(c: Company) {
    setCompany(c);
    setCompanyText(c.company_name);
    setGstChoice(null); // re-detect for the newly chosen company
    setError('');
  }

  const enterTo = (row: number, col: number) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    goto(row, col);
  };

  // ---- navigation between cards ------------------------------------------------------------------
  function next() {
    if (step === 1) {
      if (!company) { setError('Pick the company from the list (add it under Companies first if it is new).'); goto(0, 0); return; }
      if (!gstMode) { setError('Choose whether the company is inside or outside Gujarat.'); goto(1, 0); return; }
      setError(''); setStep(2);
    } else if (step === 2) {
      const filled = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.description.trim());
      if (filled.length === 0) { setError('Add at least one item with a description.'); goto(0, 0); return; }
      const bad = filled.find(({ r }) => toNum(r.qty) === 0 || toNum(r.rate) === 0);
      if (bad) { setError(`Enter a quantity and a rate for item ${bad.i + 1}.`); goto(bad.i, toNum(bad.r.qty) === 0 ? 1 : 3); return; }
      if (advanceTooBig) { setError('The advance cannot be more than the invoice value.'); goto(rows.length, 0); return; }
      setError(''); setStep(3);
    }
  }
  function back() { setError(''); setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s)); }

  async function create() {
    if (!company || !gstMode) return;
    setSaving(true);
    try {
      const res = await proformaInvoiceRepository.save({
        id: editingId ?? undefined,
        company_id: company.company_id,
        po_number: poNumber.trim(),
        po_date: poDate,
        gst_mode: gstMode,
        advance: totals.advance,
        pbg_percent: (pbg ?? 0) as PbgPercent,
        payment_terms: paymentTerms.trim(),
        delivery_terms: deliveryTerms.trim(),
        items: rows.filter((r) => r.description.trim()).map((r) => ({ description: r.description.trim(), qty: toNum(r.qty), unit: r.unit.trim(), rate: toNum(r.rate) })),
      });
      toast.notify(editingId === null ? `Proforma invoice created — ${res.pi_number}` : `Proforma invoice ${res.pi_number} updated`);
      if (editingId === null) promptEmail('pi', res.id);   // new PI: open the shared, pre-filled e-mail card
      const fy = res.pi_number.split('/').pop()?.trim() ?? '';
      navigate(`/proforma-invoices?company=${company.company_id}&fy=${encodeURIComponent(fy)}&highlight=${res.id}`, { replace: true });
    } catch (e) {
      toast.notify(`Failed to save: ${e instanceof Error ? e.message : 'Unknown error'}`, 'error');
      setSaving(false);
    }
  }

  function choosePbg(value: 5 | 10) {
    setPbg(value);
    setError('');
    requestAnimationFrame(() => goto(buttonsRow2, 1)); // boxes are gone → on to Next
  }
  function changePbg() {
    setPbg(null);
    requestAnimationFrame(() => goto(rows.length + 1, 0));
  }

  const gstLabel = (m: GstMode) => (m === 'IGST' ? 'Outside Gujarat' : 'Inside Gujarat');

  // ---- render --------------------------------------------------------------------------------------
  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-fade-in pb-8">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/proforma-invoices')}
          className="grid place-items-center h-10 w-10 rounded-xl bg-white border border-ink-200 text-ink-600 hover:bg-ink-50 transition-colors"
          aria-label="Back to proforma invoices"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-ink-900">{editingId === null ? 'New Proforma Invoice' : `Edit Proforma Invoice ${piNumber}`}</h2>
          <p className="text-xs text-ink-500">{editingId === null ? `P/I No. ${piNumber} — confirmed when you create it` : 'Changes are saved onto the same invoice number'}</p>
        </div>
      </div>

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

      <LoadingOverlay visible={saving} label={editingId === null ? 'Creating proforma invoice…' : 'Saving changes…'} />

      <Card className="p-5 sm:p-6">
        {ready && (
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
                        <span className="block truncate text-xs text-ink-500">{[c.location, c.gst_number].filter(Boolean).join(' · ')}</span>
                      </span>
                    )}
                    onSelect={selectCompany}
                    onAdvance={() => goto(2, 0)}
                    navRow={0}
                    navCol={0}
                    ariaLabel="Company name"
                    placeholder="Start typing, e.g. “gal”"
                    inputClassName={fieldCls}
                  />
                  {companiesFailed && <p className="mt-1.5 text-xs text-warning-700">Couldn’t load the company list from the server.</p>}
                  {!companiesFailed && companyText.trim() && !company && suggestions.length === 0 && (
                    <p className="mt-1.5 text-xs text-ink-500">No saved company matches. Add it under Companies first — a proforma invoice needs a saved company.</p>
                  )}
                </div>

                {/* address + GST of the selected company (fetched, not typed) */}
                <div className="rounded-2xl bg-ink-50 p-4 text-sm" aria-live="polite">
                  {company ? (
                    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-ink-500">Address</dt>
                        <dd className="whitespace-pre-line font-medium text-ink-900">{companyAddress(company) || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-500">GST No.</dt>
                        <dd className="font-medium text-ink-900">{company.gst_number || '—'}</dd>
                        {!company.gst_number && (
                          <p className="mt-1 flex items-start gap-1 text-xs text-warning-700">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> No GST number saved for this company — add it under Companies so it prints on the invoice.
                          </p>
                        )}
                      </div>
                    </dl>
                  ) : (
                    <p className="text-ink-500">Pick a company — its address and GST number appear here.</p>
                  )}
                </div>

                {/* tax treatment */}
                <div role="radiogroup" aria-label="Tax treatment">
                  <p className="mb-1.5 text-xs font-medium text-ink-600">Tax treatment</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {([['CGST_SGST', 'Inside Gujarat', 'CGST 9% + SGST 9%'], ['IGST', 'Outside Gujarat', 'IGST 18%']] as const).map(([mode, title, hint], col) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={gstMode === mode}
                        onClick={() => { setGstChoice(mode); setError(''); }}
                        data-nav-row={1}
                        data-nav-col={col}
                        className={`rounded-2xl border px-4 py-3 text-left transition-all outline-none focus:ring-2 focus:ring-teal-500/30 ${
                          gstMode === mode ? 'border-navy-600 bg-navy-50 text-navy-800' : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50'}`}
                      >
                        <span className="block text-sm font-semibold">{title}</span>
                        <span className="block text-xs text-ink-500">{hint}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-ink-500" aria-live="polite">
                    {company && detection.mode
                      ? `Detected ${gstLabel(detection.mode)} from the company's ${detection.source === 'gst' ? 'GST number' : 'address'}${gstChoice && gstChoice !== detection.mode ? ' — you chose differently' : ''}.`
                      : company ? 'Could not tell from the GST number or address — please choose.' : ''}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${ids}-po`} className="mb-1.5 block text-xs font-medium text-ink-600">PO Number</label>
                    <input id={`${ids}-po`} value={poNumber} onChange={(e) => setPoNumber(e.target.value)} onKeyDown={enterTo(2, 2)}
                      data-nav-row={2} data-nav-col={0} placeholder="Customer's PO number" className={fieldCls} />
                  </div>
                  <div>
                    <label htmlFor={`${ids}-podate`} className="mb-1.5 block text-xs font-medium text-ink-600">PO Date</label>
                    <input id={`${ids}-podate`} type="date" value={poDate} onChange={(e) => setPoDate(e.target.value)} onKeyDown={enterTo(3, 0)}
                      data-nav-row={2} data-nav-col={1} className={fieldCls} />
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-ink-600">PI Number <span className="font-normal text-ink-400">(automatic)</span></p>
                    <p className="flex h-11 items-center rounded-2xl bg-ink-50 px-3.5 text-sm font-medium text-ink-800">{piNumber}</p>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-ink-600">PI Date <span className="font-normal text-ink-400">(today)</span></p>
                    <p className="flex h-11 items-center rounded-2xl bg-ink-50 px-3.5 text-sm font-medium text-ink-800">{piDate.split('-').reverse().join('-')}</p>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={next} data-nav-row={3} data-nav-col={0}>Next</Button>
                </div>
              </div>
            )}

            {/* ================= CARD 2 ================= */}
            {step === 2 && (
              <div className="space-y-5">
                <ItemsTable rows={rows} setRows={setRows} cardRef={cardRef} exitRow={buttonsRow2} onEdit={() => setError('')} />

                <dl className="ml-auto w-full max-w-md space-y-1.5 text-sm" aria-label="Financial summary">
                  <SummaryLine label="Material Value" value={rs(totals.material)} />
                  {gstMode === 'IGST' && <SummaryLine label={`IGST @ ${GST_PERCENT}%`} value={rs(totals.igst)} />}
                  {gstMode === 'CGST_SGST' && (
                    <>
                      <SummaryLine label={`CGST @ ${GST_PERCENT / 2}%`} value={rs(totals.cgst)} />
                      <SummaryLine label={`SGST @ ${GST_PERCENT / 2}%`} value={rs(totals.sgst)} />
                    </>
                  )}
                  <SummaryLine label="Invoice Value" value={rs(totals.invoice)} strong />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <dt className="text-ink-600"><label htmlFor={`${ids}-adv`}>Less: Advance</label></dt>
                    <dd>
                      <input
                        id={`${ids}-adv`}
                        type="number" min="0" step="any" inputMode="decimal"
                        value={advance}
                        onChange={(e) => { setAdvance(e.target.value); setError(''); }}
                        onKeyDown={enterTo(rows.length + 1, 0)}
                        data-nav-row={rows.length}
                        data-nav-col={0}
                        aria-invalid={advanceTooBig}
                        placeholder="0"
                        className={`h-10 w-40 rounded-xl border bg-white px-3 text-right text-sm tabular-nums outline-none focus:ring-2 focus:ring-teal-500/20 ${advanceTooBig ? 'border-danger-500' : 'border-ink-200 focus:border-steel-400'}`}
                      />
                    </dd>
                  </div>
                  {advanceTooBig && <p className="text-right text-xs text-danger-600" role="alert">More than the invoice value ({rs(totals.invoice)}).</p>}
                  <SummaryLine label="Balance Due" value={rs(totals.balance)} />

                  {/* PBG: two boxes; picking one swaps them for the "Less: PBG @ x%" line */}
                  {pbg === null ? (
                    <div className="flex items-center justify-between gap-3 pt-1" role="group" aria-label="Less: PBG — choose a percentage">
                      <dt className="text-ink-600">Less: PBG</dt>
                      <dd className="flex gap-2">
                        {([5, 10] as const).map((p, col) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => choosePbg(p)}
                            data-nav-row={rows.length + 1}
                            data-nav-col={col}
                            aria-label={`PBG at ${p} percent`}
                            className="h-10 w-20 rounded-xl border border-ink-200 bg-white text-sm font-semibold text-ink-700 outline-none transition-colors hover:border-navy-500 hover:bg-navy-50 focus:border-navy-600 focus:ring-2 focus:ring-teal-500/30"
                          >
                            {p}%
                          </button>
                        ))}
                      </dd>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <dt className="flex items-center gap-2 text-ink-600">
                        Less: PBG @ {pbg}%
                        <button
                          type="button"
                          onClick={changePbg}
                          data-nav-row={rows.length + 1}
                          data-nav-col={0}
                          className="rounded-md px-1.5 py-0.5 text-xs font-medium text-steel-600 underline outline-none hover:text-navy-700 focus:ring-2 focus:ring-teal-500/30"
                        >
                          Change
                        </button>
                      </dt>
                      <dd className="font-medium tabular-nums text-ink-800">− {rs(totals.pbgAmount)}</dd>
                    </div>
                  )}

                  <div className="border-t border-ink-200 pt-2">
                    <SummaryLine label="Net Payable" value={rs(totals.net)} strong large />
                  </div>
                </dl>

                <div className="flex justify-between pt-1">
                  <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={back} data-nav-row={buttonsRow2} data-nav-col={0}>Back</Button>
                  <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={next} data-nav-row={buttonsRow2} data-nav-col={1}>Next</Button>
                </div>
              </div>
            )}

            {/* ================= CARD 3 ================= */}
            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <label htmlFor={`${ids}-pay`} className="mb-1.5 block text-xs font-medium text-ink-600">Payment Terms</label>
                  <input id={`${ids}-pay`} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} onKeyDown={enterTo(1, 0)}
                    data-nav-row={0} data-nav-col={0} placeholder="e.g. 100% advance" className={fieldCls} />
                </div>
                <div>
                  <label htmlFor={`${ids}-del`} className="mb-1.5 block text-xs font-medium text-ink-600">Delivery Terms</label>
                  <input id={`${ids}-del`} value={deliveryTerms} onChange={(e) => setDeliveryTerms(e.target.value)} onKeyDown={enterTo(2, 1)}
                    data-nav-row={1} data-nav-col={0} placeholder="e.g. 4-6 weeks from the date of advance" className={fieldCls} />
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl bg-ink-50 p-4 text-sm sm:grid-cols-4">
                  <Summary label="Company" value={company?.company_name ?? ''} />
                  <Summary label="P/I No." value={piNumber} />
                  <Summary label="Invoice Value" value={rs(totals.invoice)} />
                  <Summary label="Net Payable" value={rs(totals.net)} bold />
                </dl>

                <div className="flex justify-between pt-1">
                  <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={back} data-nav-row={2} data-nav-col={0}>Back</Button>
                  <div className="flex gap-2.5">
                    <Button variant="outline" leftIcon={<Eye className="h-4 w-4" />} onClick={() => setPreviewing(true)} data-nav-row={2} data-nav-col={1}>Preview</Button>
                    <Button leftIcon={<Check className="h-4 w-4" />} onClick={create} loading={saving} data-nav-row={2} data-nav-col={2}>{editingId === null ? 'Create' : 'Save changes'}</Button>
                  </div>
                </div>
              </div>
            )}

            <p role="alert" className={`mt-4 text-sm text-danger-600 ${error ? '' : 'sr-only'}`}>{error}</p>
          </div>
        )}
      </Card>

      {previewing && company && gstMode && (
        <PreviewOverlay
          title={`Proforma Invoice ${piNumber}`}
          onClose={() => setPreviewing(false)}
          action={<Button leftIcon={<Check className="h-4 w-4" />} loading={saving} onClick={create}>{editingId === null ? 'Create' : 'Save changes'}</Button>}
        >
          <PiDocument pi={{
            pi_number: piNumber, pi_date: piDate, po_number: poNumber.trim(), po_date: poDate || null,
            company_name: company.company_name, company_address: company.company_address ?? '', gst_number: company.gst_number ?? '',
            gst_mode: gstMode, material_value: totals.material, igst_amount: totals.igst, cgst_amount: totals.cgst, sgst_amount: totals.sgst,
            invoice_value: totals.invoice, advance: totals.advance, balance_due: totals.balance, pbg_percent: pbg ?? 0, pbg_amount: totals.pbgAmount, net_payable: totals.net,
            items: rows.filter((r) => r.description.trim()).map((r) => ({ description: r.description.trim(), qty: toNum(r.qty), unit: r.unit.trim(), rate: toNum(r.rate) })),
          }} />
        </PreviewOverlay>
      )}

      <p className="text-center text-2xs text-ink-400">
        Enter → next field · Arrow keys move between fields · Enter on Rate adds a row · Ctrl+Delete removes a row
      </p>
    </div>
  );
}

function SummaryLine({ label, value, strong, large }: { label: string; value: ReactNode; strong?: boolean; large?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className={strong ? 'font-semibold text-ink-900' : 'text-ink-600'}>{label}</dt>
      <dd className={`tabular-nums ${strong ? 'font-bold text-navy-800' : 'font-medium text-ink-800'} ${large ? 'text-lg' : ''}`}>{value}</dd>
    </div>
  );
}

function Summary({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={`truncate ${bold ? 'font-bold text-navy-800' : 'font-medium text-ink-900'}`}>{value}</dd>
    </div>
  );
}
