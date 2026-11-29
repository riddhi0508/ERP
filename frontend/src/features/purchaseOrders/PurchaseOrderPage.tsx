import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { ArrowLeft, FilePlus2, FileText, FileType2, Mail, Plus, Save, Trash2 } from 'lucide-react';
import { Card } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { LoadingOverlay, ErrorState } from '@/widgets/State';
import { ShimmerRow } from '@/widgets/Shimmer';
import { useToast } from '@/widgets/Toast';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { purchaseOrderRepository } from '@/repositories';
import { financialYearShort } from '@/utils/quotationNo';
import { formatNumber } from '@/utils/format';
import poLogo from '@/assets/po_logo.png';
import poSignature from '@/assets/po_signature.png';

// Purchase Order — laid out like the company's PO sheet (PURCHASE ORDER / M/s. + Delivery at /
// PO number + date / Qt. Ref + date / item table / totals / terms / signature), with the
// editable parts as inputs:
//   M/s. (company name + address) · Qt. Ref No. + its date · PO date (today, editable) ·
//   Description / Qty / Unit / Rate per item · Payment Terms · Delivery
// Automatic: PO number (RAJ/26-27/001, restarting each 1 April), Sr. No., Amount = Rate × Qty,
// Total Basic, GST @ 18 %, Total with GST.

const GST_PERCENT = 18;
const MIN_ROWS = 6; // the sheet always shows 6 item rows; unused ones stay blank

interface ItemRow {
  key: string;
  description: string;
  qty: string;
  unit: string;
  rate: string;
}

const newRow = (): ItemRow => ({ key: `r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, description: '', qty: '', unit: '', rate: '' });
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const rs = (n: number) => `Rs. ${formatNumber(n, Number.isInteger(round2(n)) ? 0 : 2)}`;

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

// Used only if get_next_po_number.php cannot be reached; the server still assigns the real number on save.
const fallbackNumber = () => `RAJ/${financialYearShort()}/001`;

const cell = 'border border-ink-300 align-middle';
const input = 'w-full bg-transparent px-2 py-1.5 text-sm text-ink-900 outline-none rounded-sm hover:bg-steel-50/70 focus:bg-steel-50 focus:ring-1 focus:ring-steel-400';

export function PurchaseOrderPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { promptEmail, canEmail } = useDocumentEmail();
  const { id } = useParams();
  const editingId = id && id !== 'new' && Number.isFinite(Number(id)) ? Number(id) : null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(editingId);
  const [dirty, setDirty] = useState(false);

  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState(todayIso());
  const [qtRefNo, setQtRefNo] = useState('');
  const [qtRefDate, setQtRefDate] = useState('');
  const [vendor, setVendor] = useState('');
  const [rows, setRows] = useState<ItemRow[]>([newRow()]);
  const [paymentTerms, setPaymentTerms] = useState('');
  const [delivery, setDelivery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    (async () => {
      try {
        if (editingId === null) {
          const next = await purchaseOrderRepository.nextNumber().catch(() => fallbackNumber());
          if (!active) return;
          setPoNumber(next);
          setPoDate(todayIso());
          setQtRefNo(''); setQtRefDate(''); setVendor(''); setPaymentTerms(''); setDelivery('');
          setRows([newRow()]);
          setSavedId(null);
        } else {
          const po = await purchaseOrderRepository.get(editingId);
          if (!active) return;
          setPoNumber(po.po_number);
          setPoDate(po.po_date?.slice(0, 10) ?? todayIso());
          setQtRefNo(po.qt_ref_no ?? '');
          setQtRefDate(po.qt_ref_date ? po.qt_ref_date.slice(0, 10) : '');
          setVendor(po.vendor_text ?? '');
          setPaymentTerms(po.payment_terms ?? '');
          setDelivery(po.delivery ?? '');
          setRows(po.items.length
            ? po.items.map((it) => ({ ...newRow(), description: it.description, qty: String(it.qty), unit: it.unit, rate: String(it.rate) }))
            : [newRow()]);
          setSavedId(editingId);
        }
        setDirty(false);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [id, editingId]);

  const touch = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setDirty(true); };

  const amounts = useMemo(() => rows.map((r) => round2(num(r.qty) * num(r.rate))), [rows]);
  const totalBasic = useMemo(() => round2(amounts.reduce((a, b) => a + b, 0)), [amounts]);
  const gst = round2((totalBasic * GST_PERCENT) / 100);
  const totalWithGst = round2(totalBasic + gst);
  const blankRows = Math.max(0, MIN_ROWS - rows.length);

  function updateRow(key: string, patch: Partial<ItemRow>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setDirty(true);
  }
  function addRow() { setRows((prev) => [...prev, newRow()]); setDirty(true); }
  function removeRow(key: string) {
    setRows((prev) => (prev.length <= 1 ? [newRow()] : prev.filter((r) => r.key !== key)));
    setDirty(true);
  }

  async function save() {
    if (!vendor.trim()) { toast.notify('Enter the company name and address (M/s.)', 'error'); return; }
    const items = rows
      .filter((r) => r.description.trim())
      .map((r) => ({ description: r.description.trim(), qty: num(r.qty), unit: r.unit.trim(), rate: num(r.rate) }));
    if (items.length === 0) { toast.notify('Add at least one item with a description', 'error'); return; }
    setSaving(true);
    try {
      const res = await purchaseOrderRepository.save({
        id: savedId ?? undefined,
        po_date: poDate || todayIso(),
        qt_ref_no: qtRefNo.trim(),
        qt_ref_date: qtRefDate,
        vendor_text: vendor.trim(),
        payment_terms: paymentTerms.trim(),
        delivery: delivery.trim(),
        items,
      });
      setPoNumber(res.po_number);
      setSavedId(res.id);
      setDirty(false);
      toast.notify(`Purchase order saved — ${res.po_number}`);
      if (editingId === null) {
        promptEmail('po', res.id);   // a brand-new PO: offer the pre-filled e-mail card
        navigate(`/purchase-order/${res.id}`, { replace: true });
      }
    } catch (e) {
      toast.notify(`Failed to save: ${e instanceof Error ? e.message : 'Unknown error'}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  function download(kind: 'word' | 'pdf') {
    if (savedId === null) { toast.notify('Save the purchase order first to download it', 'info'); return; }
    if (dirty) { toast.notify('You have unsaved changes — save first so the download includes them', 'info'); return; }
    window.open(kind === 'pdf' ? purchaseOrderRepository.pdfUrl(savedId) : purchaseOrderRepository.docxUrl(savedId), '_blank');
  }

  function startNew() {
    if (dirty && !window.confirm('Discard the unsaved changes and start a new purchase order?')) return;
    navigate('/purchase-order/new');
  }

  if (loading) return <div className="space-y-4">{Array.from({ length: 5 }).map((_, i) => <ShimmerRow key={i} />)}</div>;
  if (error) return <ErrorState message="Couldn't load this purchase order." onRetry={() => navigate('/purchase-orders')} />;

  return (
    <div className="space-y-5 animate-fade-in pb-8">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => navigate('/purchase-orders')}
          className="grid place-items-center h-10 w-10 rounded-xl bg-white border border-ink-200 text-ink-600 hover:bg-ink-50 transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-ink-900 truncate">{poNumber}</h2>
          <p className="text-xs text-ink-500">{savedId === null ? 'New purchase order' : 'Saved purchase order'}</p>
        </div>
        {can('purchase_orders.create') && (
        <Button variant="outline" size="sm" leftIcon={<FilePlus2 className="h-4 w-4" />} onClick={startNew}>
          New PO
        </Button>
        )}
        {can('purchase_orders.download') && (
          <>
        <Button variant="outline" size="sm" leftIcon={<FileType2 className="h-4 w-4" />} onClick={() => download('word')}>
          Word
        </Button>
        <Button variant="outline" size="sm" leftIcon={<FileText className="h-4 w-4" />} onClick={() => download('pdf')}>
          PDF
        </Button>
          </>
        )}
        {savedId !== null && canEmail('po') && (
          <Button variant="outline" size="sm" leftIcon={<Mail className="h-4 w-4" />} onClick={() => promptEmail('po', savedId)}>
            Email
          </Button>
        )}
        {can(savedId === null ? 'purchase_orders.create' : 'purchase_orders.edit') && (
        <Button size="sm" leftIcon={<Save className="h-4 w-4" />} onClick={save}>
          Save
        </Button>
        )}
      </div>

      <LoadingOverlay visible={saving} label="Saving purchase order…" />

      <Card className="p-3 sm:p-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] table-fixed border-collapse border-2 border-ink-800 text-sm text-ink-900">
            <colgroup>
              <col style={{ width: '5.1%' }} />
              <col style={{ width: '10.3%' }} />
              <col style={{ width: '8.5%' }} />
              <col style={{ width: '31.1%' }} />
              <col style={{ width: '6.7%' }} />
              <col style={{ width: '6.7%' }} />
              <col style={{ width: '15.7%' }} />
              <col style={{ width: '15.9%' }} />
            </colgroup>
            <tbody>
              {/* PURCHASE ORDER */}
              <tr><td colSpan={8} className={`${cell} py-2 text-center text-lg font-bold`}>PURCHASE ORDER</td></tr>

              {/* Letterhead */}
              <tr>
                <td colSpan={2} className={`${cell} p-2 text-center`}>
                  <img src={poLogo} alt="Rajyog Industries" className="mx-auto h-24 w-auto" />
                </td>
                <td colSpan={6} className={`${cell} px-3 py-2`}>
                  <p className="text-[26px] leading-9 text-red-600">RAJYOG INDUSTRIES</p>
                  <p>Plot No. 5209, Near Seven Water Tank, GIDC Ankleshwar - 393002,</p>
                  <p>Gujrat – India. Ph no. – 9979544756 / 9099021320 / 9099022320</p>
                  <p className="break-words">Email :- info@rajyogind.com / rajind.ank23@yahoo.com / marketing.rajyog@yahoo.com</p>
                </td>
              </tr>

              {/* M/s. (input) + Delivery at (fixed) */}
              <tr>
                <td colSpan={4} className={`${cell} align-top p-0`}>
                  <div className="flex items-start gap-1 px-2 pt-1.5">
                    <span className="pt-1 whitespace-nowrap">M/s.</span>
                    <textarea
                      value={vendor}
                      onChange={(e) => touch(setVendor)(e.target.value)}
                      rows={4}
                      placeholder={'Company name\nAddress line 1\nAddress line 2'}
                      aria-label="M/s. company name and address"
                      className={`${input} resize-y placeholder:text-ink-400`}
                    />
                  </div>
                </td>
                <td colSpan={4} className={`${cell} align-top px-3 py-2`}>
                  <p>Delivery at :</p>
                  <p>RAJYOG INDUSTRIES</p>
                  <p>PLOT NO. 5209, NEAR SEVAN WATER TANK, GIDC, ANKLESHWAR. 393002</p>
                  <p>GST NO. - 24AOHPP7393E1ZO</p>
                </td>
              </tr>

              {/* PO Number + date */}
              <tr>
                <td colSpan={2} className={`${cell} py-2 text-center`}>PO Number</td>
                <td colSpan={4} className={`${cell} px-3 py-2 font-medium`}>{poNumber}</td>
                <td className={`${cell} py-2 text-center`}>DATE :-</td>
                <td className={cell}>
                  <input type="date" value={poDate} onChange={(e) => touch(setPoDate)(e.target.value)} aria-label="PO date" className={input} />
                </td>
              </tr>

              {/* Qt. Ref No. + date */}
              <tr>
                <td colSpan={2} className={`${cell} py-2 text-center`}>Qt. Ref No.</td>
                <td colSpan={4} className={cell}>
                  <input value={qtRefNo} onChange={(e) => touch(setQtRefNo)(e.target.value)} aria-label="Quotation reference number" className={input} />
                </td>
                <td className={`${cell} py-2 text-center`}>DATE :-</td>
                <td className={cell}>
                  <input type="date" value={qtRefDate} onChange={(e) => touch(setQtRefDate)(e.target.value)} aria-label="Quotation reference date" className={input} />
                </td>
              </tr>

              {/* Column headings */}
              <tr className="h-12">
                <td className={`${cell} px-1 text-center leading-tight`}>Sr.<br />No.</td>
                <td colSpan={3} className={`${cell} text-center`}>Description of Good</td>
                <td className={`${cell} text-center`}>Qty.</td>
                <td className={`${cell} text-center`}>Unit</td>
                <td className={`${cell} text-center`}>Rate</td>
                <td className={`${cell} text-center`}>Amount</td>
              </tr>

              {/* Items */}
              {rows.map((r, i) => (
                <tr key={r.key} className="group">
                  <td className={`${cell} text-center`}>{i + 1}</td>
                  <td colSpan={3} className={cell}>
                    <textarea
                      value={r.description}
                      onChange={(e) => updateRow(r.key, { description: e.target.value })}
                      rows={3}
                      aria-label={`Description of item ${i + 1}`}
                      className={`${input} resize-y`}
                    />
                  </td>
                  <td className={cell}>
                    <input type="number" min="0" step="any" value={r.qty} onChange={(e) => updateRow(r.key, { qty: e.target.value })} aria-label={`Quantity of item ${i + 1}`} className={`${input} text-center`} />
                  </td>
                  <td className={cell}>
                    <input value={r.unit} onChange={(e) => updateRow(r.key, { unit: e.target.value })} aria-label={`Unit of item ${i + 1}`} className={`${input} text-center`} />
                  </td>
                  <td className={cell}>
                    <input type="number" min="0" step="any" value={r.rate} onChange={(e) => updateRow(r.key, { rate: e.target.value })} aria-label={`Rate of item ${i + 1}`} className={`${input} text-center`} />
                  </td>
                  <td className={`${cell} px-2 text-right tabular-nums`}>
                    <span className="inline-flex items-center justify-end gap-1">
                      {amounts[i] > 0 ? rs(amounts[i]) : ''}
                      <button type="button" onClick={() => removeRow(r.key)} aria-label={`Remove item ${i + 1}`} className="p-1 text-ink-300 hover:text-danger-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
              {Array.from({ length: blankRows }).map((_, i) => (
                <tr key={`blank-${i}`} className="h-12">
                  <td className={cell} />
                  <td colSpan={3} className={cell} />
                  <td className={cell} /><td className={cell} /><td className={cell} /><td className={cell} />
                </tr>
              ))}

              {/* Totals */}
              <tr className="h-8">
                <td className={cell} />
                <td colSpan={3} className={`${cell} px-3 text-right text-base font-bold`}>TOTAL BASIC</td>
                <td className={cell} /><td className={cell} /><td className={cell} />
                <td className={`${cell} px-2 text-right text-base font-bold tabular-nums`}>{rs(totalBasic)}</td>
              </tr>
              <tr className="h-8">
                <td className={cell} />
                <td colSpan={3} className={`${cell} px-3 text-right`}>GST&nbsp; @ {GST_PERCENT} %</td>
                <td className={cell} /><td className={cell} /><td className={cell} />
                <td className={`${cell} px-2 text-right tabular-nums`}>{rs(gst)}</td>
              </tr>
              {[0, 1].map((n) => (
                <tr key={`gap-${n}`} className="h-8">
                  <td className={cell} /><td colSpan={3} className={cell} />
                  <td className={cell} /><td className={cell} /><td className={cell} /><td className={cell} />
                </tr>
              ))}
              <tr className="h-2"><td colSpan={8} className={cell} /></tr>
              <tr className="h-10">
                <td colSpan={7} className={`${cell} px-3 text-right text-base font-bold`}>TOTAL WITH GST</td>
                <td className={`${cell} px-2 text-right text-base font-bold tabular-nums`}>{rs(totalWithGst)}</td>
              </tr>

              {/* Terms */}
              <tr>
                <td colSpan={3} className={`${cell} px-3 py-2 text-right`}>PAYMENT TERMS</td>
                <td colSpan={5} className={cell}>
                  <input value={paymentTerms} onChange={(e) => touch(setPaymentTerms)(e.target.value)} aria-label="Payment terms" className={input} />
                </td>
              </tr>
              <tr>
                <td colSpan={3} className={`${cell} px-3 py-2 text-right`}>DELIVERY</td>
                <td colSpan={5} className={cell}>
                  <input value={delivery} onChange={(e) => touch(setDelivery)(e.target.value)} aria-label="Delivery" className={input} />
                </td>
              </tr>

              {/* Note + signature */}
              <tr>
                <td colSpan={6} className={`${cell} h-6`} style={{ backgroundColor: '#ccffff' }} />
                <td colSpan={2} rowSpan={2} className={`${cell} px-2 py-2 text-center font-bold`}>
                  <p>For RAJYOG INDUSTRIES</p>
                  <img src={poSignature} alt="Authorised signature" className="mx-auto my-1 h-14 w-auto" />
                  <p>Authorised Signatory</p>
                </td>
              </tr>
              <tr>
                <td colSpan={6} className={`${cell} px-4 py-3 text-center`}>
                  Payment will be withheld unless the supply material is complete with test certificate  / warranty certificate / manual. Please also wirte the Purchase Order Number in the Bill and Challan
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={addRow}>
            Add item
          </Button>
          <p className="text-2xs text-ink-400">Amount = Rate × Qty · GST is {GST_PERCENT}% of Total Basic</p>
        </div>
      </Card>
    </div>
  );
}
