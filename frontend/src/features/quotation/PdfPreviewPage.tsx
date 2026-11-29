import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, Share2, Printer, Pencil, AlertTriangle, FileType2,
} from 'lucide-react';
import { Card } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { EmptyState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAuth } from '@/auth/AuthContext';
import { useWizard } from './WizardContext';
import { quotationRepository } from '@/repositories';
import { withToken } from '@/network/apiClient';
import { formatCurrency, formatDate } from '@/utils/format';
import { PRODUCTS } from '@/constants';
import { baseDiameter, capacityVolumes, dishType, defaultManholeId } from './anfdCalculations';
import { defaultMotorHp, defaultGearboxModel } from './componentDefaults';
import rajyogLogo from '@/assets/rajyog_logo.png';
import type { QuotationDetail } from '@/models';

// Matches the layout of the company's real reference quotation document
// (RAJ/26-27/144 — "RAJYOG INDUSTRIES ... QUOTATION"): a letterhead table,
// a Technical Specification Sheet, a single lump-sum "Commercial Offer"
// line (NOT an itemised BOM — the customer-facing document never shows the
// per-part cost breakdown), Documents/Exclusions, and Terms & Conditions.
//
// Data source: if the URL has a numeric :id, this fetches the saved
// quotation from get_quotation.php so a saved quotation can always be
// re-opened for viewing (from the quotations list, or a company's
// quotations page) — not just the one currently open in the wizard. If
// there's no saved quotation yet (a brand-new one being previewed before
// saving), it falls back to the in-progress wizard preview snapshot.

interface PreviewItem {
  description: string;
  thickness?: number;
}

interface Preview {
  quotationNo: string;
  poNumber: string;
  poDate: string;
  quotationDate: string;
  product: string;
  designType: string;
  variation: string;
  capacityLabel: string;
  clientName: string;
  clientLocation: string;
  grandTotal: number;
  items: PreviewItem[];
  manholeId: string;
  motorName: string;
  gearboxName: string;
}

export function PdfPreviewPage() {
  const { can } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const wizard = useWizard();
  const w = wizard.state;

  const editingId = id && /^\d+$/.test(id) ? Number(id) : null;
  const [detail, setDetail] = useState<QuotationDetail | null>(null);
  const [loading, setLoading] = useState(editingId !== null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (editingId === null) return;
    let active = true;
    setLoading(true);
    quotationRepository.get(editingId)
      .then((d) => { if (active) setDetail(d); })
      .catch(() => { if (active) setNotFound(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [editingId]);

  // Build a single `preview` shape regardless of source (saved row vs
  // in-progress wizard snapshot) so the JSX below doesn't need to branch.
  const wizardPreview = w.preview;
  let detailMeta: Record<string, unknown> = {};
  if (detail?.meta) {
    try { detailMeta = JSON.parse(detail.meta); } catch { detailMeta = {}; }
  }
  const preview: Preview | null = detail
    ? {
      quotationNo: detail.quotation_no,
      poNumber: detail.po_number,
      poDate: detail.po_date ?? '',
      quotationDate: detail.quotation_date,
      product: detail.product,
      designType: detail.design_type,
      variation: detail.variation,
      capacityLabel: detail.capacity,
      clientName: detail.client_name,
      clientLocation: detail.client_location,
      grandTotal: detail.grand_total,
      items: detail.items.map((i) => ({ description: i.description, thickness: i.thickness })),
      // Older saved quotations (before pi_number/meta existed) fall back to
      // the capacity's own default bore rather than showing nothing.
      manholeId: (detailMeta.manholeId as string) ?? defaultManholeId(detail.capacity),
      motorName: detail.motor_name,
      gearboxName: detail.gearbox_name,
    }
    : wizardPreview
      ? {
        quotationNo: wizardPreview.quotationNo,
        poNumber: '',
        poDate: '',
        quotationDate: new Date().toISOString(),
        product: w.product ?? '',
        designType: w.designType ?? '',
        variation: w.variation ?? '',
        capacityLabel: w.capacity?.label ?? '',
        clientName: wizardPreview.customer?.company_name ?? '',
        clientLocation: wizardPreview.customer?.location ?? '',
        grandTotal: wizardPreview.grandTotal,
        items: wizardPreview.items.map((i) => ({ description: i.description, thickness: i.thickness })),
        manholeId: wizardPreview.manholeId ?? defaultManholeId(w.capacity?.label),
        motorName: w.motor?.motor_name ?? '',
        gearboxName: w.gearbox?.gearbox ?? '',
      }
      : null;

  const product = PRODUCTS.find((p) => p.code === preview?.product);

  function handlePrint() {
    window.print();
  }

  function handleDownloadWord() {
    if (editingId === null) {
      toast.notify('Save the quotation first to download it as a Word document', 'info');
      return;
    }
    // generate_quotation_docx.php fills the RAJYOG letterhead template
    // (config/templates/quotation_template.docx) with this quotation's
    // data via PHPWord's TemplateProcessor and streams it back — see
    // api/generate_quotation_docx.php in this delivery.
    const base = import.meta.env.VITE_API_BASE_URL ?? '';
    window.open(withToken(`${base}/generate_quotation_docx.php?id=${editingId}`), '_blank');
  }

  function handleDownloadPdf() {
    if (editingId === null) {
      toast.notify('Save the quotation first to download it as a PDF', 'info');
      return;
    }
    // generate_quotation_pdf.php fills the same RAJYOG letterhead Word
    // template as handleDownloadWord() above, then converts that exact
    // filled document to PDF server-side (LibreOffice headless) — see
    // api/generate_quotation_pdf.php. This gives a PDF that matches the
    // Word document's real layout, instead of the browser's print-to-PDF
    // rendering the on-screen HTML preview.
    const base = import.meta.env.VITE_API_BASE_URL ?? '';
    window.open(withToken(`${base}/generate_quotation_pdf.php?id=${editingId}`), '_blank');
  }

  function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: preview?.quotationNo, url }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast.notify('Link copied to clipboard');
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="shimmer h-20 rounded-2xl" />
        <div className="shimmer h-96 rounded-2xl" />
      </div>
    );
  }

  if (notFound || !product || !preview) {
    return (
      <Card>
        <EmptyState
          icon={<AlertTriangle className="h-8 w-8" />}
          title="No quotation ready for preview"
          description="Return to the quotation screen and use Preview PDF, or open a saved quotation from the Quotations list."
          action={{ label: 'Go to Portfolio', onClick: () => navigate('/portfolio') }}
        />
      </Card>
    );
  }

  const equipmentDescription = `${preview.capacityLabel} ${preview.variation === 'Non GMP' ? 'N-GMP' : 'GMP'} ${product.fullName}${preview.designType ? ` (${preview.designType})` : ''}`;

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-center justify-between gap-3 print:hidden"> 
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="grid place-items-center h-10 w-10 rounded-xl text-ink-600 hover:bg-ink-100 transition-colors"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-lg font-bold text-ink-900">PDF Preview</h2>
            <p className="text-sm text-ink-500">{preview.quotationNo}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {editingId !== null && (
            <Button variant="outline" size="sm" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/quotation/${editingId}`)}>
              <span className="hidden sm:inline">Edit</span>
            </Button>
          )}
          <Button variant="outline" size="sm" leftIcon={<Share2 className="h-4 w-4" />} onClick={handleShare}>
            <span className="hidden sm:inline">Share</span>
          </Button>
          <Button variant="outline" size="sm" leftIcon={<Printer className="h-4 w-4" />} onClick={handlePrint}>
            <span className="hidden sm:inline">Print</span>
          </Button>
          {can('quotations.download') && (
            <>
              <Button variant="outline" size="sm" leftIcon={<FileType2 className="h-4 w-4" />} onClick={handleDownloadWord}>
                <span className="hidden sm:inline">Word</span>
              </Button>
              <Button size="sm" leftIcon={<Download className="h-4 w-4" />} onClick={handleDownloadPdf}>
                <span className="hidden sm:inline">Download PDF</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <Card className="p-0 overflow-hidden print:shadow-none print:border-0">
        <div className="p-6 sm:p-8">
          {/* Letterhead — matches the reference doc's header table:
              company block, then Quotation No./Date row, then Client/Location row. */}
          <div className="flex items-start justify-center gap-3 pb-4 border-b-2 border-navy-700 text-center">
            <img src={rajyogLogo} alt="Rajyog Industries" className="h-14 w-14 object-contain shrink-0" />
            <div>
              <h1 className="text-xl font-bold text-navy-800">RAJYOG INDUSTRIES</h1>
              <p className="text-xs text-ink-500">Manufacturing of Chemical &amp; Pharmaceutical Equipment</p>
              <p className="text-2xs text-ink-500">
                Plot No. 5209, Near Seven Water Tank, GIDC, Ankleshwar, Gujarat – 393002
                (02646-238483 / 9099021320 / 9099022320 / 9979544756)
              </p>
              <p className="text-2xs text-ink-500">Email: Info@rajyogind.com / rajind.ank23@yahoo.com · www.rajyogind.com</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-x-4 gap-y-2 py-4 border-b border-ink-200 text-sm">
            <HeaderCell label="Quotation No." value={preview.quotationNo} />
            {preview.poNumber && <HeaderCell label="PO No." value={preview.poNumber} />}
            {preview.poNumber && preview.poDate && <HeaderCell label="PO Date" value={formatDate(preview.poDate)} />}
            <HeaderCell label="Date" value={formatDate(preview.quotationDate)} />
            <HeaderCell label="Client Name" value={preview.clientName || '—'} />
            <HeaderCell label="Location" value={preview.clientLocation || '—'} />
          </div>

          <div className="text-center py-4">
            <h2 className="text-base font-bold tracking-wide text-navy-800">QUOTATION</h2>
            <p className="text-sm text-ink-700 mt-2">
              <span className="font-semibold">Subject: </span>
              Quotation for {equipmentDescription}
            </p>
          </div>

          {product.code === 'ANFD' && <TechnicalSpecification preview={preview} />}

          {/* Commercial Offer — a single lump-sum line, matching the
              reference document exactly. The itemised BOM/costing
              breakdown is an internal working sheet, not part of the
              customer-facing quotation. */}
          <div className="mt-8 break-before-page">
            <h2 className="text-base font-bold text-navy-800 border-b-2 border-navy-700 pb-2">COMMERCIAL OFFER</h2>
            <div className="overflow-hidden rounded-2xl border border-ink-200 mt-3">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-navy-700 text-white text-left">
                    <th className="px-4 py-2.5 font-semibold text-xs uppercase tracking-wide w-16">Sr. No.</th>
                    <th className="px-4 py-2.5 font-semibold text-xs uppercase tracking-wide">Equipment Description</th>
                    <th className="px-4 py-2.5 font-semibold text-xs uppercase tracking-wide text-right w-24">Qty.</th>
                    <th className="px-4 py-2.5 font-semibold text-xs uppercase tracking-wide text-right w-40">Price / Each</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    <td className="px-4 py-3 text-ink-800">1.</td>
                    <td className="px-4 py-3 text-ink-800 font-medium">{equipmentDescription}</td>
                    <td className="px-4 py-3 text-right text-ink-700">1 No.</td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-navy-800">{formatCurrency(preview.grandTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-2xs text-ink-500 mt-2">Prices quoted are Ex-works, exclusive of duties &amp; taxes. Valid for 7 days from the quotation date.</p>
          </div>

          <DocumentsAndExclusions />

          <div className="mt-8 pt-6 border-t border-ink-200">
            <p className="text-sm text-ink-700">Thanks &amp; Regards From,</p>
            <p className="text-sm font-bold text-navy-800">RAJYOG INDUSTRIES,</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

function HeaderCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-2xs font-semibold text-ink-400 uppercase tracking-wide">{label}</p>
      <p className="text-sm font-semibold text-ink-900 mt-0.5">{value}</p>
    </div>
  );
}

// Built from every field of the reference document (RAJ/26-27/144, the
// 10 KL N-GMP unit) — not abridged. Numbers that genuinely vary with vessel
// size are computed from this specific quotation's real data (capacity,
// manhole bore, limpet size, motor/gearbox selection) using the same
// functions the costing engine uses (anfdCalculations.ts /
// componentDefaults.ts), so a 3 KL quotation shows 2000mm ID — not the
// 10 KL reference's 3500mm — and so on for every capacity in between.
// Design pressure/temperature/hydro-test/finish/material notes are held
// constant across capacities: the reference document is the only real data
// point for these, and nothing in the app's calculation engine scales them
// by capacity, so there's no more-accurate number to substitute.
function TechnicalSpecification({ preview }: { preview: Preview }) {
  const { capacityLabel, variation, items, manholeId, motorName, gearboxName } = preview;
  const contactPart = variation === 'Non GMP' ? 'SS 316 / MS' : 'SS 316 / SS 316';

  const idMm = baseDiameter(capacityLabel);
  const idM = idMm / 1000;
  const volumes = capacityVolumes(capacityLabel);
  // Filter area = bottom-plate area (π/4 × ID²) — checked against the
  // reference doc: 3500mm ID -> π/4×3.5² = 9.62 m², matching its stated
  // 9.6 m² almost exactly, so this is the real formula, not an estimate.
  const filterAreaM2 = (Math.PI / 4) * idM * idM;
  const dish = dishType(capacityLabel);

  const findThickness = (desc: string) => items.find((i) => i.description.trim().toUpperCase() === desc)?.thickness;
  const shellThk = findThickness('SHELL');
  const dishThk = findThickness('DISH');
  const bottomThk = findThickness('BOTTOM PLATE');

  const motor = motorName || `${defaultMotorHp(capacityLabel)} HP`;
  const gearbox = gearboxName || defaultGearboxModel(capacityLabel);
  const bore = manholeId || defaultManholeId(capacityLabel);

  const specRows: [string, string][] = [
    ['Contact / Non-Contact Part', contactPart],
    ['Design Pressure', 'Vessel: F.V. to 3 Kg/cm² · Limpet: 4 Kg/cm²'],
    ['Design Temperature', 'Vessel: 150 °C · Limpet: 150 °C'],
    ['Hydro-test Pressure', 'Vessel: 4 Kg/cm² · Limpet: 5.2 Kg/cm²'],
    ['Diameter of the Equipment', `${idMm} ID mm`],
    ['Working Volume', volumes ? `${volumes.working.toLocaleString('en-IN')} LTR` : '—'],
    ['Max. Cake Volume', volumes ? `${volumes.cake.toLocaleString('en-IN')} LTR` : '—'],
    ['Filter Area (Nominal)', `${filterAreaM2.toFixed(1)} M²`],
    ['Dish End Type', dish],
    ['Shell Thickness', shellThk ? `${shellThk} Thk. mm` : '— (see BOM)'],
    ['Dish Thickness', dishThk ? `${dishThk} Thk. mm` : '— (see BOM)'],
    ['Bottom Plate Thickness', bottomThk ? `${bottomThk} Thk. mm` : '— (see BOM)'],
    ['Limpet Coil', '3 Thk. Half cut mm'],
    ['Bottom Limpet', '3 Thk. Half cut mm'],
    ['Agitator Shaft', 'Hollow Heated shaft'],
    ['Agitator Blade Type', 'Specially designed S-type for pressing & cutting of the material cake'],
    ['Bottom Arrangement', 'Flat bottom covered with bottom limpet for heating & stiffener support; filter cloth fixed on bottom plate with SS Patti, with M.L. collection manifold'],
    ['Filter Medium', 'P.P. Woven cloth, 10 to 15 Microns'],
    ['Product Filter', '5 Micron P.P. Woven Filter bag with nozzle for air/nitrogen purging; hinged cover'],
    ['Manhole', `${bore} mm ID — SS 316 clad on MS Flange`],
    ['Sight & Light Glass', 'Provided with Teflon wiper assembly'],
    ['Spray Pipe', 'Spray ring with perforation holes inside the vessel top dish for cake washing & cleaning'],
    ['"O" Ring & Gasket', 'Silicon "O" Rings & PTFE packing'],
    ['Rotary Union', 'Two-way type Rotary Joint, Std. Make (MS)'],
    ['Vessel Support', '4 Nos. Leg (MS)'],
    ['Finishing', 'Internal 240 Grit mirror polish; external SS acid-washed, MS parts epoxy painted'],
    ['Covering Guard', 'Agitator stool assembly covered with MS sheet'],
  ];

  const driveRows: [string, string][] = [
    ['Electrical Motor for Agitator', `${motor} Flameproof, IIA/IIB Group, F Class, IE-2`],
    ['Gear Box', `${gearbox} — Helical Parallel Hollow Shaft with Key-way`],
    ['Agitator Seal', 'Stuffing box with Gland Packing'],
    ['Electrical Push Button Station (Flameproof)', 'Hydraulic motor On/Off · Agitator Reverse/Forward/Stop · Emergency Stop'],
    ['Electrical Control Panel (Non-Flameproof)', 'MCB for motor, contactors, overload relays, RYB indicator, and timer'],
  ];

  const hydraulicRows: [string, string][] = [
    ['Hydraulic Power-pack', 'Lever operated, 1 HP × 1440 RPM Flameproof, IIA/IIB Group, F Class, IE-2'],
    ['Hydraulic Power Pack Controls', 'Agitator Up/Down lever · Discharge Valve Open/Close lever'],
    ['Hydraulic Cylinders', 'Agitator Up/Down: 2 Nos. MS · Discharge Valve Plug: 1 No. MS'],
  ];

  return (
    <div className="mt-6">
      <h2 className="text-base font-bold text-navy-800 border-b-2 border-navy-700 pb-2">TECHNICAL SPECIFICATION SHEET</h2>
      <p className="text-xs text-ink-600 mt-2 leading-relaxed">
        Cylindrical, vertical vessel with top dish end and flat bottom, fixed type, with heating limpet coil on top
        shell &amp; bottom. Vessel supported on 4 Nos. legs; agitator assembly mounted on top dish end; hydraulic
        power pack mounted on the vessel for easy operation. Plug-type discharge valve on shell with hinge for easy
        operation &amp; maintenance.
      </p>
      <table className="mt-3 w-full text-xs border border-ink-200">
        <tbody>
          {specRows.map(([label, value], index) => (
            <tr key={label} className={index % 2 ? 'bg-ink-50/50' : ''}>
              <td className="w-1/3 px-3 py-2 font-semibold text-ink-700 border-b border-ink-100 align-top">{label}</td>
              <td className="px-3 py-2 text-ink-600 border-b border-ink-100">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="text-sm font-bold text-navy-800 mt-6 mb-2">Drive System Detail</h3>
      <table className="w-full text-xs border border-ink-200">
        <tbody>
          {driveRows.map(([label, value], index) => (
            <tr key={label} className={index % 2 ? 'bg-ink-50/50' : ''}>
              <td className="w-1/3 px-3 py-2 font-semibold text-ink-700 border-b border-ink-100 align-top">{label}</td>
              <td className="px-3 py-2 text-ink-600 border-b border-ink-100">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="text-sm font-bold text-navy-800 mt-6 mb-2">Hydraulic System</h3>
      <table className="w-full text-xs border border-ink-200">
        <tbody>
          {hydraulicRows.map(([label, value], index) => (
            <tr key={label} className={index % 2 ? 'bg-ink-50/50' : ''}>
              <td className="w-1/3 px-3 py-2 font-semibold text-ink-700 border-b border-ink-100 align-top">{label}</td>
              <td className="px-3 py-2 text-ink-600 border-b border-ink-100">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>

    </div>
  );
}

function DocumentsAndExclusions() {
  const documents = [
    'Installation, Operation and maintenance manual.',
    'Test certificates of main raw materials used for the fabrication of the equipment. Guarantee / Warranty Certificates of bought out items as supplied by the vendors.',
  ];
  const exclusions = [
    "Inter-connecting pipelines for the equipment's, valves & instruments.",
    'Utilities & Civil works',
    'Electrical wiring between FLP & NFLP Panel',
    'Hydraulic Oils in Powerpack',
    'Condenser & Receiver for Drying',
    'Online Sampling Valve',
    'Any other item which is not mentioned above.',
  ];
  return (
    <div className="mt-8 break-before-page">
      <h2 className="text-base font-bold text-navy-800 border-b-2 border-navy-700 pb-2">DOCUMENTS &amp; EXCLUSIONS</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-3">
        <div>
          <p className="text-xs font-semibold text-ink-700 uppercase tracking-wide mb-2">Documents</p>
          <ol className="text-xs text-ink-600 space-y-1.5 list-decimal list-inside">
            {documents.map((d) => <li key={d}>{d}</li>)}
          </ol>
        </div>
        <div>
          <p className="text-xs font-semibold text-ink-700 uppercase tracking-wide mb-2">Exclusions</p>
          <ol className="text-xs text-ink-600 space-y-1.5 list-decimal list-inside">
            {exclusions.map((e) => <li key={e}>{e}</li>)}
          </ol>
        </div>
      </div>
    </div>
  );
}