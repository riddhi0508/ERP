import type { ReactNode } from 'react';
import logo from '@/assets/rajyog_logo.png';
import stamp from '@/assets/rajyog_stamp.png';
import watermark from '@/assets/rajyog_watermark.jpg';

/**
 * The look shared by the on-screen Proforma Invoice and Purchase Order. It mirrors templates/pi_template.docx and
 * po_template.docx (the Word/PDF): Cambria text, the company name in red Revue, navy table headings, light grey lines,
 * see-through tables with the faded logo watermark behind them, and the signature + stamp block.
 * If those Word templates are restyled, this is the one place to bring the screen back in line.
 */
export const LINE = '#B8C4D2';
export const NAVY = '#172C4D';

const SERIF = "Cambria, 'Times New Roman', Georgia, serif";

export function SheetFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="relative mx-auto w-full max-w-[860px] overflow-hidden bg-white shadow-md print:shadow-none" style={{ fontFamily: SERIF, border: `1px solid ${LINE}`, color: '#0f172a' }}>
      <img src={watermark} alt="" aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 w-[64%] -translate-x-1/2 -translate-y-1/2 select-none opacity-[0.11] mix-blend-multiply" />
      <div className="relative">
        <div className="py-2.5 text-center text-[15px] font-bold tracking-wide" style={{ color: NAVY, borderBottom: `1px solid ${LINE}` }}>{title}</div>
        <Letterhead />
        {children}
      </div>
    </div>
  );
}

function Letterhead() {
  return (
    <div className="flex items-center gap-4 px-4 py-3" style={{ borderBottom: `1px solid ${LINE}` }}>
      <img src={logo} alt="Rajyog Industries" className="h-[84px] w-auto shrink-0" />
      <div className="min-w-0">
        <p className="text-[34px] font-bold leading-none tracking-wide" style={{ fontFamily: "Revue, 'Arial Black', Impact, sans-serif", color: '#EE0000' }}>RAJYOG INDUSTRIES</p>
        <p className="mt-1.5 text-[12px] leading-snug">Plot No. 5209, Near Seven Water Tank, GIDC Ankleshwar - 393002,</p>
        <p className="text-[12px] leading-snug">Gujrat – India. Ph no. – 9979544756 / 9099021320 / 9099022320</p>
        <p className="text-[12px] leading-snug">Email :- info@rajyogind.com / rajind.ank23@yahoo.com / marketing.rajyog@yahoo.com</p>
      </div>
    </div>
  );
}

/** Navy column heading row used by the item tables. */
export function Th({ children, w, align = 'center' }: { children: ReactNode; w?: string; align?: 'left' | 'center' | 'right' }) {
  return <th className="px-2 py-1.5 text-[12px] font-bold text-white" style={{ background: NAVY, border: `1px solid ${NAVY}`, width: w, textAlign: align }}>{children}</th>;
}

export function Td({ children, align = 'left', bold, colSpan, className = '' }: { children?: ReactNode; align?: 'left' | 'center' | 'right'; bold?: boolean; colSpan?: number; className?: string }) {
  return <td colSpan={colSpan} className={`px-2 py-1 align-top text-[12.5px] ${bold ? 'font-bold' : ''} ${className}`} style={{ border: `1px solid ${LINE}`, textAlign: align }}>{children}</td>;
}

/** "For RAJYOG INDUSTRIES" + the signature / stamp picture + "Authorised Signatory". */
export function SignatureBlock() {
  return (
    <div className="flex flex-col items-center justify-between gap-1 px-3 py-2 text-center">
      <p className="text-[12.5px] font-bold">For RAJYOG INDUSTRIES</p>
      <img src={stamp} alt="Signature and stamp" className="h-[70px] w-auto" />
      <p className="text-[12.5px] font-bold">Authorised Signatory</p>
    </div>
  );
}
