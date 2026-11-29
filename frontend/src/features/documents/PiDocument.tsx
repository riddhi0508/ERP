
import { LINE, SheetFrame, SignatureBlock, Td, Th } from './DocumentSheet';
import { dmy, qtyDoc, rsDoc } from './docFormat';

/** Everything the printed Proforma Invoice needs. A saved PI (ProformaInvoiceDetail) fits this; so does the wizard's unsaved one. */
export interface PiSheetData {
  pi_number: string;
  pi_date: string;
  po_number: string;
  po_date: string | null;
  company_name: string;
  company_address: string;
  gst_number: string;
  gst_mode: 'IGST' | 'CGST_SGST';
  material_value: number;
  igst_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  invoice_value: number;
  advance: number;
  balance_due: number;
  pbg_percent: number;
  pbg_amount: number;
  net_payable: number;
  items: Array<{ description: string; qty: number; unit: string; rate: number; amount?: number }>;
}

const GST = 18;
const MIN_ROWS = 7;

/** On-screen twin of the PI Word/PDF (templates/pi_template.docx). */
export function PiDocument({ pi }: { pi: PiSheetData }) {
  const taxRows: Array<[string, number]> = pi.gst_mode === 'IGST'
    ? [[`IGST VAT @ ${GST} %`, pi.igst_amount]]
    : [[`CGST VAT @ ${GST / 2} %`, pi.cgst_amount], [`SGST VAT @ ${GST / 2} %`, pi.sgst_amount]];
  const hasDeductions = pi.advance > 0 || pi.pbg_percent > 0;
  const sums: Array<[string, number]> = [];
  if (pi.advance > 0) { sums.push(['Less: Advance', pi.advance]); sums.push(['Balance Due', pi.balance_due]); }
  if (pi.pbg_percent > 0) sums.push([`Less: PBG @ ${pi.pbg_percent} %`, pi.pbg_amount]);
  if (hasDeductions) sums.push(['Net Payable', pi.net_payable]);
  const filler = Math.max(0, MIN_ROWS - pi.items.length);
  const addressLines = pi.company_address.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  return (
    <SheetFrame title="PROFORMA INVOICE">
      {/* M/s + PO / PI references */}
      <div className="grid grid-cols-[1.35fr_1fr] text-[12.5px]" style={{ borderBottom: `1px solid ${LINE}` }}>
        <div className="px-3 py-2" style={{ borderRight: `1px solid ${LINE}` }}>
          <p><span className="font-semibold">M/s. :</span> <span className="font-bold">{pi.company_name}</span></p>
          {addressLines.map((l, i) => <p key={i} className="pl-[2.3em]">{l}</p>)}
        </div>
        <div>
          <div className="grid grid-cols-2" style={{ borderBottom: `1px solid ${LINE}` }}>
            <p className="px-3 py-2" style={{ borderRight: `1px solid ${LINE}` }}>PO No. : {pi.po_number || ''}</p>
            <p className="px-3 py-2">Date : {dmy(pi.po_date)}</p>
          </div>
          <div className="grid grid-cols-2">
            <p className="px-3 py-2" style={{ borderRight: `1px solid ${LINE}` }}>P/I No. : {pi.pi_number}</p>
            <p className="px-3 py-2">Date : {dmy(pi.pi_date)}</p>
          </div>
        </div>
      </div>
      <p className="px-3 py-1.5 text-[12.5px]" style={{ borderBottom: `1px solid ${LINE}` }}>G.S.T. NO. : {pi.gst_number}</p>

      {/* items */}
      <table className="w-full border-collapse">
        <thead>
          <tr><Th w="7%">Sr. No.</Th><Th>Description of Good</Th><Th w="8%">Qty.</Th><Th w="8%">Unit</Th><Th w="15%">Rate</Th><Th w="17%">Amount</Th></tr>
        </thead>
        <tbody>
          {pi.items.map((it, i) => (
            <tr key={i}>
              <Td align="center">{i + 1}</Td><Td>{it.description}</Td><Td align="center">{qtyDoc(it.qty)}</Td><Td align="center">{it.unit}</Td>
              <Td align="right">{rsDoc(it.rate)}</Td><Td align="right">{rsDoc(it.amount ?? it.qty * it.rate)}</Td>
            </tr>
          ))}
          {Array.from({ length: filler }).map((_, i) => <tr key={`f${i}`}><Td>&nbsp;</Td><Td /><Td /><Td /><Td /><Td /></tr>)}
          <tr><Td colSpan={5} align="right" bold>TOTAL BASIC</Td><Td align="right" bold>{rsDoc(pi.material_value)}</Td></tr>
          {taxRows.map(([label, value]) => <tr key={label}><Td colSpan={5} align="right">{label}</Td><Td align="right">{rsDoc(value)}</Td></tr>)}
          <tr><Td colSpan={5} align="right" bold>TOTAL WITH GST</Td><Td align="right" bold>{rsDoc(pi.invoice_value)}</Td></tr>
          {sums.map(([label, value], i) => (
            <tr key={label}>
              <Td colSpan={5} align="right" bold={i === sums.length - 1 && hasDeductions}>{label}</Td>
              <Td align="right" bold={i === sums.length - 1 && hasDeductions}>{rsDoc(value)}</Td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* billing + bank + signature */}
      <div className="grid grid-cols-[1.35fr_1fr] text-[12.5px]">
        <div style={{ borderRight: `1px solid ${LINE}` }}>
          <p className="py-1.5 text-center" style={{ borderBottom: `1px solid ${LINE}` }}>RAJYOG INDUSTRIES BILLING DETAIL</p>
          <Row k="G.S.T. NO. :" v="24AOHPP7393E1ZO" />
          <Row k="PAN NO. :" v="AOHPP7393E" />
          <p className="py-1.5 text-center font-bold text-white" style={{ background: '#172C4D' }}>BANK DETAIL</p>
          <Row k="BANK NAME" v="BANK OF BARODA" bold />
          <Row k="BRANCH" v="ANKLESHWAR GIDC" bold />
          <Row k="A/C NO." v="67740500000440" bold />
          <Row k="IFSC CODE" v={'BARB0VJANKL (Where "0" is Zero)'} bold last />
        </div>
        <div className="flex items-center justify-center"><SignatureBlock /></div>
      </div>
    </SheetFrame>
  );
}

function Row({ k, v, bold, last }: { k: string; v: string; bold?: boolean; last?: boolean }) {
  return (
    <div className="grid grid-cols-[34%_1fr]" style={{ borderBottom: last ? undefined : `1px solid ${LINE}` }}>
      <p className="px-3 py-1.5" style={{ borderRight: `1px solid ${LINE}` }}>{k}</p>
      <p className={`px-3 py-1.5 ${bold ? 'font-bold' : ''}`}>{v}</p>
    </div>
  );
}

