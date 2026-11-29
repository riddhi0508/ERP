import { LINE, SheetFrame, SignatureBlock, Td, Th } from './DocumentSheet';
import { dmy, qtyDoc, rsDoc } from './docFormat';

export interface PoSheetData {
  po_number: string;
  po_date: string;
  qt_ref_no: string;
  qt_ref_date: string | null;
  vendor_text: string;
  payment_terms: string;
  delivery: string;
  total_basic: number;
  gst_amount: number;
  total_with_gst: number;
  items: Array<{ description: string; qty: number; unit: string; rate: number; amount?: number }>;
}

const MIN_ROWS = 5;

/** On-screen twin of the PO Word/PDF (templates/po_template.docx). */
export function PoDocument({ po }: { po: PoSheetData }) {
  const vendorLines = po.vendor_text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
  const filler = Math.max(0, MIN_ROWS - po.items.length);
  return (
    <SheetFrame title="PURCHASE ORDER">
      <div className="grid grid-cols-[1.2fr_1fr] text-[12.5px]" style={{ borderBottom: `1px solid ${LINE}` }}>
        <div className="px-3 py-2" style={{ borderRight: `1px solid ${LINE}` }}>
          {vendorLines.map((l, i) => (
            <p key={i} className={i === 0 ? '' : 'pl-[2.3em]'}>{i === 0 && <span className="font-semibold">M/s. : </span>}<span className={i === 0 ? 'font-bold' : ''}>{l}</span></p>
          ))}
        </div>
        <div className="px-3 py-2 leading-snug">
          <p>Delivery at :</p>
          <p>RAJYOG INDUSTRIES</p>
          <p>PLOT NO. 5209, NEAR SEVAN WATER TANK,</p>
          <p>GIDC, ANKLESHWAR. 393002</p>
          <p>GST NO. - 24AOHPP7393E1ZO</p>
        </div>
      </div>

      <div className="grid grid-cols-[18%_1fr_14%_20%] text-[12.5px]" style={{ borderBottom: `1px solid ${LINE}` }}>
        <Cell>PO Number</Cell><Cell bold>{po.po_number}</Cell><Cell right>DATE :-</Cell><Cell last>{dmy(po.po_date)}</Cell>
        <Cell top>Qt. Ref No.</Cell><Cell top>{po.qt_ref_no}</Cell><Cell top right>DATE :-</Cell><Cell top last>{dmy(po.qt_ref_date)}</Cell>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr><Th w="7%">Sr. No.</Th><Th>Description of Good</Th><Th w="8%">Qty.</Th><Th w="8%">Unit</Th><Th w="15%">Rate</Th><Th w="17%">Amount</Th></tr>
        </thead>
        <tbody>
          {po.items.map((it, i) => (
            <tr key={i}>
              <Td align="center">{i + 1}</Td><Td>{it.description}</Td><Td align="center">{qtyDoc(it.qty)}</Td><Td align="center">{it.unit}</Td>
              <Td align="right">{rsDoc(it.rate)}</Td><Td align="right">{rsDoc(it.amount ?? it.qty * it.rate)}</Td>
            </tr>
          ))}
          {Array.from({ length: filler }).map((_, i) => <tr key={`f${i}`}><Td>&nbsp;</Td><Td /><Td /><Td /><Td /><Td /></tr>)}
          <tr><Td colSpan={5} align="right" bold>TOTAL BASIC</Td><Td align="right" bold>{rsDoc(po.total_basic)}</Td></tr>
          <tr><Td colSpan={5} align="right">GST @ 18 %</Td><Td align="right">{rsDoc(po.gst_amount)}</Td></tr>
          <tr><Td colSpan={5} align="right" bold>TOTAL WITH GST</Td><Td align="right" bold>{rsDoc(po.total_with_gst)}</Td></tr>
        </tbody>
      </table>

      <div className="grid grid-cols-[22%_1fr] text-[12.5px]" style={{ borderBottom: `1px solid ${LINE}` }}>
        <Cell right>PAYMENT TERMS</Cell><Cell last>{po.payment_terms}</Cell>
        <Cell top right>DELIVERY</Cell><Cell top last>{po.delivery}</Cell>
      </div>

      <div className="grid grid-cols-[1.35fr_1fr] text-[12.5px]">
        <p className="px-4 py-4 text-center leading-snug" style={{ borderRight: `1px solid ${LINE}` }}>
          Payment will be withheld unless the supply material is complete with test certificate / warranty certificate / manual.
          Please also write the Purchase Order Number in the Bill and Challan
        </p>
        <div className="flex items-center justify-center"><SignatureBlock /></div>
      </div>
    </SheetFrame>
  );
}

function Cell({ children, right, bold, top, last }: { children?: React.ReactNode; right?: boolean; bold?: boolean; top?: boolean; last?: boolean }) {
  return (
    <div className={`px-3 py-1.5 ${right ? 'text-right' : ''} ${bold ? 'font-bold' : ''}`} style={{ borderRight: last ? undefined : `1px solid ${LINE}`, borderTop: top ? `1px solid ${LINE}` : undefined }}>
      {children}
    </div>
  );
}
