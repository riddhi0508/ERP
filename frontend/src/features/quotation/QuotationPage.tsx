import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, FileText, Package, ChevronDown, ChevronRight,
  Layers, Scale, IndianRupee, Save, FileDown, Plus, Pencil, Trash2,
  Building2, Cog, CircleDot, FlaskConical, AlertTriangle, Disc,
} from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { InfoTile, SummaryRow } from '@/widgets/Metric';
import { TextField } from '@/widgets/Field';
import { ShimmerRow } from '@/widgets/Shimmer';
import { ErrorState, EmptyState, LoadingOverlay } from '@/widgets/State';
import { ConfirmDialog } from '@/widgets/ConfirmDialog';
import { useToast } from '@/widgets/Toast';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { useWizard } from './WizardContext';
import { CAPACITIES } from '@/constants';
import {
  materialRepository, motorRepository, gearboxRepository, stoolRepository, sealRepository,
  companyRepository, bomTemplateRepository, quotationRepository,
} from '@/repositories';
import {
  formatCurrency, formatWeight, formatDate,
} from '@/utils/format';
import { generateQuotationNo, belongsToCurrentFy } from '@/utils/quotationNo';
import { SearchSelect } from '@/widgets/SearchSelect';
import { ChevronUp } from 'lucide-react';
import type {
  BomItem, Company, MaterialRate, MotorPrice, GearboxPrice, StoolPrice, SealPrice, BomTemplateRow,
  QuotationDetail, QuotationPayload, QuotationItemPayload,
} from '@/models';
import {
  applyMocRateOverrides, assemblyAmount, bladeHubItems, capacityVolumes, defaultDischargeValveAccessorySpecs, defaultManholeBolt, defaultManholeId, dischargeValveItems,
  hasCalculatedDishAndShell, iBeamWeight, isLimpetItem, manholeItems, MANHOLE_IDS, MATERIAL_TYPE_OPTIONS, MOC_OPTIONS, normalizeMoc,
  rateFor, recalculateItem, shellThickness, type AssemblyItem, type DischargeValveAccessorySpecs, type ManholeBoltSpec, type ManholeId, type MocRateOverrides,
} from './anfdCalculations';
import {
  defaultGearboxModel, defaultMotorHp, defaultSealKey, defaultSealPrice, defaultStoolKey,
  findGearboxByModel, findMotorByHp, findSealByKey, findStoolByKey,
} from './componentDefaults';
import { groupBomItems } from './bomGroups';
import {
  LEGACY_BOUGHT_ITEMS, boughtItemsFromRows, boughtLineAmount, splitTemplateRows, type BoughtItem,
} from './boughtItems';

// The capacity option's `id` (set in constants/index.ts) already IS the
// format the backend expects, e.g. "3kl" -> table `anfd_3kl` /
// `upload_anfd_capacity.php` target table `anfd_3kl`. Previously this was
// derived from the display label via a liters/1000 calculation, but the old
// capacity list was liter-based (100 L, 250 L, ...) and never produced a
// value that matched any real backend table. Capacity IDs are now the
// source of truth — no conversion needed.

// Bought-out items (the cost sheet's "Bought Item List") come from the uploaded
// Excel sheet for this exact configuration — see boughtItems.ts. They are held
// in component state (`fixedItems`) so every name, qty and amount is editable.
// Until a configuration's sheet has been uploaded with its bought-out items,
// the previous default list (LEGACY_BOUGHT_ITEMS) is used so quotes keep working.
// ("I Bolt For Manhole" lives in the Manhole group as Length × Qty, not here.)

const DEFAULT_LABOUR_PERCENT = 10; // Labour as a % of the fabrication total (editable per quotation)
const DEFAULT_SEAL_PRICE = 160000; // Only used when a saved quotation has no seal price; the seal master (seal_prices) supplies the real default per capacity.

// "Hydraulic Motor" (1 HP x 1440 RPM) reuses the same motor master list as
// "Main Motor" — motorRepository doesn't distinguish HP/RPM, so this just
// tries to auto-pick a matching entry by name; the person can still pick a
// different one from the dropdown if the master list names it differently.
function findHydraulicMotor(list: MotorPrice[]): MotorPrice | null {
  return list.find((m) => /1\s?HP/i.test(m.motor_name) && /1440/.test(m.motor_name)) ?? null;
}

function readMocRateOverrides(value: unknown): MocRateOverrides {
  if (!value || typeof value !== 'object') return {};
  const saved = value as Record<string, unknown>;
  return MOC_OPTIONS.reduce<MocRateOverrides>((overrides, moc) => {
    const rate = saved[moc];
    if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 0) overrides[moc] = Math.round(rate);
    return overrides;
  }, {});
}

function savedMocRateOverrides(meta: Record<string, unknown>, detail: QuotationDetail): MocRateOverrides {
  const overrides = readMocRateOverrides(meta.mocRateOverrides);
  const headerRates: Record<(typeof MOC_OPTIONS)[number], unknown> = {
    'SS 316': detail.ss316_rate,
    'SS 304': detail.ss304_rate,
    'IS 2062': detail.is2062_rate,
  };
  for (const moc of MOC_OPTIONS) {
    if (overrides[moc] !== undefined) continue;
    const rate = Number(headerRates[moc]);
    if (Number.isFinite(rate) && rate > 0) overrides[moc] = Math.round(rate);
  }
  return overrides;
}

// quotation_anf.dart's loadBom() always prepends these two rows itself —
// they are never part of the get_anfd_3kl.php response — before appending
// whatever the backend template returns. Weight/rate are left at 0 here
// (same as "Add Item") since the Dart app derives DISH/SHELL weight from a
// geometry formula (capacity → base diameter → torispherical/ellipsoidal
// head calc) that this simpler weight×rate model doesn't have; fill them in
// per quotation same as before, or ask to have that formula ported too.
function getFixedBomItems(capacity?: string, product?: string): BomItem[] {
  if (!hasCalculatedDishAndShell(product)) return [];
  const stamp = Date.now();
  return [
    {
      id: `b-dish-${stamp}`,
      description: 'DISH',
      material: 'SS 316',
      weight: 0,
      rate: 0,
      amount: 0,
      category: 'PLATE',
      thickness: 8,
      qty: 1,
    },
    {
      id: `b-shell-${stamp}`,
      description: 'SHELL',
      material: 'SS 316',
      weight: 0,
      rate: 0,
      amount: 0,
      category: 'PLATE',
      thickness: shellThickness(capacity),
      qty: 1,
    },
  ];
}

function isManholeOrDischargeValveItem(item: Pick<BomItem, 'description'>): boolean {
  const description = item.description.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return description.includes('MANHOLE') || description.includes('DISCHARGEVALVE') || description.startsWith('DV');
}

export function QuotationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const wizard = useWizard();
  const toast = useToast();
  const { promptEmail } = useDocumentEmail();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [bom, setBom] = useState<BomItem[]>([]);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [saveNamePrompt, setSaveNamePrompt] = useState(false);
  const [saveMode, setSaveMode] = useState<'update' | 'new'>('update');
  const [customSaveName, setCustomSaveName] = useState('');
  // A selected row marks this as a custom quotation without changing its cost.
  const [selectedItemKeys, setSelectedItemKeys] = useState<string[]>([]);
  const [hasDeletedItem, setHasDeletedItem] = useState(false);
  const [bomWarning, setBomWarning] = useState(false);

  // Selections for the quotation (client + motor + gearbox + stool).
  const [companies, setCompanies] = useState<Company[]>([]);
  const [materialRates, setMaterialRates] = useState<MaterialRate[]>([]);
  const [mocRateOverrides, setMocRateOverrides] = useState<MocRateOverrides>({});
  const [motors, setMotors] = useState<MotorPrice[]>([]);
  const [gearboxes, setGearboxes] = useState<GearboxPrice[]>([]);
  const [stools, setStools] = useState<StoolPrice[]>([]);
  const [seals, setSeals] = useState<SealPrice[]>([]);
  const [customer, setCustomer] = useState<Company | null>(null);
  const [motor, setMotor] = useState<MotorPrice | null>(null);
  const [gearbox, setGearbox] = useState<GearboxPrice | null>(null);
  const [stool, setStool] = useState<StoolPrice | null>(null);
  const [seal, setSeal] = useState<SealPrice | null>(null);
  const [hydraulicMotor, setHydraulicMotor] = useState<MotorPrice | null>(null);
  const [sealPrice, setSealPrice] = useState(DEFAULT_SEAL_PRICE);
  const [fixedItems, setFixedItems] = useState<BoughtItem[]>(LEGACY_BOUGHT_ITEMS);
  // Where the bought-out list came from: this configuration's uploaded sheet, a saved quotation, or the old default list.
  const [boughtSource, setBoughtSource] = useState<'template' | 'saved' | 'legacy'>('legacy');
  const [newCostItemName, setNewCostItemName] = useState('');
  // Labour is a % of the fabrication total (default 10%), editable like profit.
  const [labourPercent, setLabourPercent] = useState(DEFAULT_LABOUR_PERCENT);
  const [profitPercent, setProfitPercent] = useState(30);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [quotationNo, setQuotationNo] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');   // YYYY-MM-DD, the day the client's PO was received

  // The Quotation Summary folds into a slim bar (number + total) once you scroll down, and opens again at the top of the page.
  // Opening it by hand keeps it open until you are back at the top.
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);
  const summaryHeldOpen = useRef(false);
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > 140) { if (!summaryHeldOpen.current) setSummaryCollapsed(true); }
      else if (y < 40) { summaryHeldOpen.current = false; setSummaryCollapsed(false); }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // A numeric :id in the URL means "editing a saved quotation" — the wizard
  // (/portfolio -> configure -> quotation/new) flow never sets one.
  const editingId = id && /^\d+$/.test(id) ? Number(id) : null;
  const isEditMode = editingId !== null;
  const [dvItems, setDvItems] = useState<AssemblyItem[]>(dischargeValveItems);
  const [manholeId, setManholeId] = useState<ManholeId>('400');
  const [manHoleItems, setManHoleItems] = useState<AssemblyItem[]>(() => manholeItems('400'));
  const [manholeBolt, setManholeBolt] = useState<ManholeBoltSpec>(() => defaultManholeBolt('400'));
  const [dvAccessories, setDvAccessories] = useState<DischargeValveAccessorySpecs>(defaultDischargeValveAccessorySpecs);

  const w = wizard.state;
  const quotationMaterialRates = useMemo(
    () => applyMocRateOverrides(materialRates, mocRateOverrides),
    [materialRates, mocRateOverrides],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    (async () => {
      // --- Edit mode: /quotation/:id where :id is a real saved row id ---
      if (editingId !== null) {
        try {
          const detail = await quotationRepository.get(editingId);
          if (!active) return;
          const [rateList, coList, moList, gbList, stList, slList] = await Promise.all([
            materialRepository.list().catch(() => [] as MaterialRate[]),
            companyRepository.list().catch(() => [] as Company[]),
            motorRepository.list().catch(() => [] as MotorPrice[]),
            gearboxRepository.list().catch(() => [] as GearboxPrice[]),
            stoolRepository.list().catch(() => [] as StoolPrice[]),
            sealRepository.list().catch(() => [] as SealPrice[]),
          ]);
          if (!active) return;
          setMaterialRates(rateList);
          setCompanies(coList);
          setMotors(moList);
          setGearboxes(gbList);
          setStools(stList);
          setSeals(slList);

          const capacityOption = (CAPACITIES[detail.product as keyof typeof CAPACITIES] ?? [])
            .find((c) => c.label === detail.capacity);
          wizard.set({
            product: detail.product as typeof w.product,
            designType: (detail.design_type || undefined) as typeof w.designType,
            variation: detail.variation as typeof w.variation,
            capacity: capacityOption,
          });

          setQuotationNo(detail.quotation_no);
          setPoNumber(detail.po_number ?? '');
          setPoDate(detail.po_date ? String(detail.po_date).slice(0, 10) : '');

          const matchedCustomer = coList.find((c) => c.company_name === detail.client_name) ?? {
            company_id: 0, company_name: detail.client_name, company_address: '',
            pincode: '', location: detail.client_location, company_email: detail.client_email,
            company_phone: detail.client_phone,
          };
          setCustomer(matchedCustomer);
          // Saved prices come back from the DB as numeric-looking STRINGS
          // (a normal PHP/mysqli DECIMAL-column quirk, e.g. "15000.00"),
          // not real JS numbers — coerce with Number(...) so later
          // arithmetic (totals, fabrication cost, etc.) doesn't silently
          // produce NaN the moment one of these flows into a calculation.
          const motorPrice = Number(detail.motor_price) || 0;
          const gearboxPrice = Number(detail.gearbox_price) || 0;
          const stoolPrice = Number(detail.stool_price) || 0;

          // Match by name to identify WHICH master-list row this was, but
          // always keep the PRICE that was actually saved with the
          // quotation — the master list's current price may have since
          // changed, and/or the person may have manually overridden the
          // price when they created this quotation (both motor and
          // gearbox rows are directly price-editable in this form). Using
          // the master list's current price here silently threw away
          // whatever price was actually on the saved quotation.
          const matchedMotor = moList.find((m) => m.motor_name === detail.motor_name) ?? null;
          setMotor(matchedMotor
            ? { ...matchedMotor, price: motorPrice }
            : (detail.motor_name ? { id: 0, motor_name: detail.motor_name, price: motorPrice } : null));

          const matchedGearbox = gbList.find((g) => g.gearbox === detail.gearbox_name) ?? null;
          setGearbox(matchedGearbox
            ? { ...matchedGearbox, price: gearboxPrice }
            : (detail.gearbox_name ? { id: 0, gearbox: detail.gearbox_name, price: gearboxPrice } : null));

          // Stool has no saved name/key at all (only its price) — try to find
          // a matching master row by price, then fall back to the capacity's
          // default stool row, then any row, but ALWAYS apply the saved
          // price on top so it never silently drops to 0 when no master
          // row's current price happens to match exactly.
          const matchedStool = stList.find((s) => Math.abs(s.price - stoolPrice) < 0.01)
            ?? findStoolByKey(stList, defaultStoolKey(capacityOption?.label))
            ?? stList[0]
            ?? null;
          setStool(matchedStool ? { ...matchedStool, price: stoolPrice } : null);

          let meta: Record<string, unknown> = {};
          try { meta = detail.meta ? JSON.parse(detail.meta) : {}; } catch { meta = {}; }
          setMocRateOverrides(savedMocRateOverrides(meta, detail));
          const savedManholeId = (meta.manholeId as ManholeId) ?? '400';
          setManholeId(savedManholeId);
          setManholeBolt((meta.manholeBolt as ManholeBoltSpec) ?? defaultManholeBolt(savedManholeId));
          setDvAccessories((meta.dvAccessories as DischargeValveAccessorySpecs) ?? defaultDischargeValveAccessorySpecs());
          setSealPrice(typeof meta.sealPrice === 'number' ? meta.sealPrice : DEFAULT_SEAL_PRICE);
          // Which seal master row this was (the saved PRICE above always wins over the master's current one).
          setSeal(slList.find((x) => x.capacity === (meta.sealName as string | undefined))
            ?? findSealByKey(slList, defaultSealKey(capacityOption?.label)));
          setLabourPercent(typeof meta.labourPercent === 'number' ? meta.labourPercent : DEFAULT_LABOUR_PERCENT);
          setProfitPercent(typeof meta.profitPercent === 'number' ? meta.profitPercent : 30);
          setHydraulicMotor(moList.find((m) => m.motor_name === (meta.hydraulicMotorName as string)) ?? findHydraulicMotor(moList));
          if (Array.isArray(meta.fixedItems)) {
            setFixedItems(meta.fixedItems as BoughtItem[]);
            setBoughtSource('saved');
          }
          setSelectedItemKeys(Array.isArray(meta.selectedItemKeys) ? meta.selectedItemKeys as string[] : []);
          setHasDeletedItem(Boolean(meta.hasDeletedItem));

          // Split the flat items table back into BOM / DV / Manhole rows
          // using the item_group tag (see models.ts QuotationItemPayload).
          // Items saved before item_group existed all come back as 'BOM'.
          const bomRows: BomItem[] = [];
          const dvRows: AssemblyItem[] = [];
          const mhRows: AssemblyItem[] = [];
          detail.items.forEach((item, index) => {
            const group = item.group ?? 'BOM';
            // Same DB-string coercion as the motor/gearbox/stool prices
            // above — weight/rate/amount/thickness/qty come back from
            // mysqli as numeric-looking strings, and item.amount flowing
            // into a `total + item.amount` reduce() below silently does
            // STRING CONCATENATION instead of addition the moment one
            // operand is a string, corrupting every total that touches it
            // into NaN. Coerce right where the data enters the app.
            const weight = Number(item.weight) || 0;
            const rate = Number(item.rate) || 0;
            const amount = Number(item.amount) || 0;
            const thickness = Number(item.thickness) || 0;
            const qty = Number(item.qty) || 1;
            if (group === 'DV' || group === 'MANHOLE') {
              const assembly: AssemblyItem = {
                id: `${group.toLowerCase()}-${index}`,
                description: item.description,
                material: normalizeMoc(item.moc),
                materialType: item.material_type,
                weight,
                qty,
              };
              (group === 'DV' ? dvRows : mhRows).push(assembly);
            } else if (group !== 'FIXED' && (
              hasCalculatedDishAndShell(detail.product) || !isManholeOrDischargeValveItem(item)
            )) {
              bomRows.push({
                id: `b-${index}-${Date.now()}`,
                description: item.description,
                material: normalizeMoc(item.moc),
                weight,
                rate,
                amount,
                category: item.material_type,
                thickness,
                qty,
              });
            }
          });
          setBom(bomRows);
          setDvItems(dvRows.length ? dvRows : dischargeValveItems(savedManholeId));
          setManHoleItems(mhRows.length ? mhRows : manholeItems(savedManholeId));
          setBomWarning(false);
        } catch {
          if (active) setError(true);
        } finally {
          if (active) setLoading(false);
        }
        return;
      }

      // --- New quotation flow: requires wizard selections ---
      if (!w.product || !w.variation || !w.capacity) {
        if (active) navigate('/portfolio');
        return;
      }
      try {
        // Resume an in-progress draft (e.g. after "Preview PDF" and the
        // browser back button, or a page refresh) instead of throwing the
        // person's edits away and starting over from scratch.
        const draft = wizard.state.draft;
        const draftMatches = draft
          && draft.product === w.product && draft.variation === w.variation
          && draft.capacityLabel === w.capacity.label && draft.designType === w.designType;

        // Load supporting lists in parallel (needed either way).
        const [rateList, coList, moList, gbList, stList, slList, existingQuotations] = await Promise.all([
          materialRepository.list().catch(() => [] as MaterialRate[]),
          companyRepository.list().catch(() => [] as Company[]),
          motorRepository.list().catch(() => [] as MotorPrice[]),
          gearboxRepository.list().catch(() => [] as GearboxPrice[]),
          stoolRepository.list().catch(() => [] as StoolPrice[]),
          sealRepository.list().catch(() => [] as SealPrice[]),
          quotationRepository.list().catch(() => []),
        ]);
        if (!active) return;
        setMaterialRates(rateList);
        setCompanies(coList);
        setMotors(moList);
        setGearboxes(gbList);
        setStools(stList);
        setSeals(slList);

        if (draftMatches && draft) {
          // Rehydrate everything from the draft — skip re-deriving defaults
          // so we don't clobber choices the person already made. EXCEPTION:
          // Quotation No. / PI No. are always re-derived fresh from the
          // real saved list below, never trusted from the stashed draft —
          // a draft can sit in sessionStorage for a long time (e.g. from
          // "Preview PDF" and back, without ever saving), and reusing a
          // stale cached number let a since-fixed numbering bug's old bad
          // value (e.g. "PI-2028/2026-2027") resurface even after the
          // underlying bug was fixed and the database was cleaned up.
          const currentFyQuotations = existingQuotations.filter((q) => belongsToCurrentFy(q.quotation_no));
          setQuotationNo(generateQuotationNo(currentFyQuotations.map((q) => ({ quotationNo: q.quotation_no }))));
          setPoNumber((draft.poNumber as string) ?? '');
          setPoDate((draft.poDate as string) ?? '');
          setMocRateOverrides(readMocRateOverrides(draft.mocRateOverrides));
          setBom((draft.bom as BomItem[]) ?? []);
          setDvItems((draft.dvItems as AssemblyItem[]) ?? []);
          setManHoleItems((draft.manHoleItems as AssemblyItem[]) ?? []);
          setManholeId((draft.manholeId as ManholeId) ?? '400');
          setManholeBolt((draft.manholeBolt as ManholeBoltSpec) ?? defaultManholeBolt('400'));
          setDvAccessories((draft.dvAccessories as DischargeValveAccessorySpecs) ?? defaultDischargeValveAccessorySpecs());
          setSealPrice((draft.sealPrice as number) ?? DEFAULT_SEAL_PRICE);
          setLabourPercent((draft.labourPercent as number) ?? DEFAULT_LABOUR_PERCENT);
          setProfitPercent((draft.profitPercent as number) ?? 30);
          setFixedItems((draft.fixedItems as BoughtItem[]) ?? LEGACY_BOUGHT_ITEMS);
          setBoughtSource((draft.boughtSource as 'template' | 'saved' | 'legacy' | undefined) ?? 'legacy');
          setSeal(slList.find((x) => x.capacity === (draft.sealCapacity as string | undefined)) ?? null);
          const customerId = draft.customerId as number | undefined;
          setCustomer(coList.find((c) => c.company_id === customerId) ?? null);
          const motorName = draft.motorName as string | undefined;
          setMotor(moList.find((m) => m.motor_name === motorName) ?? moList[0] ?? null);
          const gearboxModel = draft.gearboxModel as string | undefined;
          setGearbox(gbList.find((g) => g.gearbox === gearboxModel) ?? gbList[0] ?? null);
          const stoolCap = draft.stoolCapacity as string | undefined;
          setStool(stList.find((s) => s.capacity === stoolCap) ?? stList[0] ?? null);
          setHydraulicMotor(findHydraulicMotor(moList));
          setBomWarning(Boolean(draft.bomWarning));
          setLoading(false);
          return;
        }

        setMocRateOverrides({});
        // Fresh quotation — generate Quotation No. / PI No. from the real
        // saved rows for the current financial year (not an empty array),
        // so numbers actually advance instead of restarting at 1 every time.
        const currentFyQuotations = existingQuotations.filter((q) => belongsToCurrentFy(q.quotation_no));
        setQuotationNo(generateQuotationNo(currentFyQuotations.map((q) => ({ quotationNo: q.quotation_no }))));
        setPoNumber('');
        setPoDate('');

        // Pre-select components based on the chosen vessel capacity — ported
        // from motor.dart/gearbox.dart/stool.dart/mechanical_seal.dart's
        // per-capacity defaults. Falls back to the first master-list entry
        // (old behaviour) if the master list doesn't contain a matching row.
        const capacityLabel = w.capacity.label;
        const defaultMotor = findMotorByHp(moList, defaultMotorHp(capacityLabel)) ?? moList[0] ?? null;
        const defaultGearbox = findGearboxByModel(gbList, defaultGearboxModel(capacityLabel)) ?? gbList[0] ?? null;
        const defaultStool = findStoolByKey(stList, defaultStoolKey(capacityLabel)) ?? stList[0] ?? null;
        setMotor(defaultMotor);
        setGearbox(defaultGearbox);
        setStool(defaultStool);
        const defaultSeal = findSealByKey(slList, defaultSealKey(capacityLabel));
        setSeal(defaultSeal);
        setSealPrice(defaultSeal?.price ?? defaultSealPrice(capacityLabel));
        setHydraulicMotor(findHydraulicMotor(moList));
        const initialManholeId = defaultManholeId(capacityLabel);
        setManholeId(initialManholeId);
        setManHoleItems(manholeItems(initialManholeId));
        setManholeBolt(defaultManholeBolt(initialManholeId));
        setDvAccessories(defaultDischargeValveAccessorySpecs());

        // Try to fetch the server-side BOM template for this configuration.
        // capacity.id is already backend-shaped (e.g. "3kl") — see comment above.
        const typeParam = w.designType ?? '';
        const capParam = w.capacity.id;
        try {
          const rows = await bomTemplateRepository.get(w.product, typeParam, w.variation, capParam);
          if (!active) return;
          // Bought-out rows (bought_price set) go to the Bought Item List; the rest is the fabricated BOM.
          const { fabricated, bought } = splitTemplateRows(rows);
          const templateItems = fabricated.map(bomTemplateRowToBomItem);
          if (bought.length > 0) {
            setFixedItems(boughtItemsFromRows(bought));
            setBoughtSource('template');
          } else {
            setFixedItems(LEGACY_BOUGHT_ITEMS);
            setBoughtSource('legacy');
          }
          const includedItems = hasCalculatedDishAndShell(w.product)
            ? templateItems
            : templateItems.filter((item) => !isManholeOrDischargeValveItem(item));
          const mapped = applyCapacityBomDefaults(
            [...getFixedBomItems(w.capacity?.label, w.product), ...includedItems],
            w.capacity?.label, rateList, w.product,
          );
          setBom(mapped);
          setBomWarning(false);
        } catch {
          // get_bom_template.php returns "No BOM template uploaded" for configs it doesn't cover yet.
          // ANF/ANFD DISH/SHELL rows still appear even if no template is available.
          if (!active) return;
          setFixedItems(LEGACY_BOUGHT_ITEMS);
          setBoughtSource('legacy');
          const mapped = applyCapacityBomDefaults(
            getFixedBomItems(w.capacity?.label, w.product), w.capacity?.label, rateList, w.product,
          );
          setBom(mapped);
          setBomWarning(true);
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setBom((previous) => previous.map((item) => recalculateItem(
      isLimpetItem(item) ? { ...item, category: 'LIMPET' } : item,
      w.capacity?.label,
      quotationMaterialRates,
      w.product,
    )));
  }, [quotationMaterialRates, w.capacity?.label, w.product]);

  // Keep a snapshot of the in-progress quotation in the (sessionStorage-
  // backed) wizard context so that navigating to Preview PDF and back with
  // the browser's back button — or refreshing the page — restores exactly
  // what was there, instead of QuotationPage's mount effect re-running and
  // silently resetting everything back to the capacity's defaults.
  // Only relevant for the "new quotation" flow; saved-quotation edits are
  // persisted to the database instead once actually saved.
  useEffect(() => {
    if (isEditMode || loading || !w.product || !w.capacity) return;
    wizard.set({
      draft: {
        product: w.product,
        variation: w.variation,
        designType: w.designType,
        capacityLabel: w.capacity.label,
        quotationNo, poNumber, poDate,
        bom, dvItems, manHoleItems, manholeId, manholeBolt, dvAccessories,
        sealPrice, labourPercent, profitPercent, fixedItems, boughtSource, bomWarning,
        mocRateOverrides,
        sealCapacity: seal?.capacity,
        customerId: customer?.company_id,
        customerName: customer?.company_name,
        savedAt: new Date().toISOString(),
        motorName: motor?.motor_name,
        gearboxModel: gearbox?.gearbox,
        stoolCapacity: stool?.capacity,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isEditMode, loading, w.product, w.variation, w.designType, w.capacity,
    quotationNo, poNumber, poDate, bom, dvItems, manHoleItems, manholeId,
    manholeBolt, dvAccessories, sealPrice, labourPercent, profitPercent,
    fixedItems, boughtSource, bomWarning, mocRateOverrides, customer, motor, gearbox, stool, seal,
  ]);

  const live = useMemo(() => {
    const bomAmount = bom.reduce((total, item) => total + item.amount, 0);
    const dvBoltAmount = dvAccessories.bolt.length * dvAccessories.bolt.qty;
    const dvHosePipeAmount = dvAccessories.hosePipe.length * dvAccessories.hosePipe.qty;
    const dvTotal = dvItems.reduce((total, item) => total + assemblyAmount(item, quotationMaterialRates), 0)
      + dvBoltAmount + dvHosePipeAmount;
    const manholeBoltAmount = manholeBolt.length * manholeBolt.qty;
    const manholeTotal = manHoleItems.reduce((total, item) => total + assemblyAmount(item, quotationMaterialRates), 0) + manholeBoltAmount;
    // BOM weights are already extended weights: every formula in
    // calculatedWeight() applies its quantity. Multiplying them here again
    // was counting multi-quantity rows twice. Assembly rows retain their
    // per-piece weight, so they need their quantity applied here.
    const weightFor = (moc: string) => (
      bom.filter((item) => normalizeMoc(item.material) === moc)
        .reduce((total, item) => total + item.weight, 0)
      + [...dvItems, ...manHoleItems].filter((item) => normalizeMoc(item.material) === moc)
        .reduce((total, item) => total + item.weight * item.qty, 0)
    );
    const weight316 = weightFor('SS 316');
    const weight304 = weightFor('SS 304');
    const weight2062 = weightFor('IS 2062');
    const motorCost = motor?.price ?? 0;
    const gearboxCost = gearbox?.price ?? 0;
    const stoolCost = stool?.price ?? 0;
    const hydraulicMotorCost = hydraulicMotor?.price ?? 0;
    const fixedItemsTotal = fixedItems.reduce((sum, i) => sum + boughtLineAmount(i), 0);

    // Fabrication total = all 24 line items on the cost sheet:
    // Vessel(BOM) + Manhole + Discharge Valve + Gearbox + Main Motor +
    // Hydraulic Motor + Stool + Double Mechanical Seal + the fixed items.
    const boughtTotal = gearboxCost + motorCost + hydraulicMotorCost + stoolCost + sealPrice + fixedItemsTotal;
    const fabricationTotal = bomAmount + manholeTotal + dvTotal + boughtTotal;

    const labourTotal = fabricationTotal * (labourPercent / 100);
    const profit = (fabricationTotal + labourTotal) * (profitPercent / 100);
    const grandTotal = fabricationTotal + labourTotal + profit;

    return {
      // Scrap is an allowance on the final material weight only; individual
      // line-item weights, rates, and labour remain based on actual weight.
      totalWeight: (weight316 + weight304 + weight2062) * 1.05,
      bomAmount, dvTotal, dvBoltAmount, dvHosePipeAmount, manholeTotal, fabricationTotal, weight316, weight304, weight2062,
      labourTotal, motorCost, gearboxCost, stoolCost, hydraulicMotorCost, sealCost: sealPrice,
      fixedItemsTotal, boughtTotal, profit, grandTotal, manholeBoltAmount,
    };
  }, [bom, dvItems, manHoleItems, quotationMaterialRates, motor, gearbox, stool, hydraulicMotor, sealPrice, fixedItems, labourPercent, profitPercent, manholeBolt, dvAccessories]);

  const bomGroupViews = useMemo(() => groupBomItems(bom), [bom]);

  // Total of ONLY what is ticked (plain item amounts — no labour / profit added).
  // A ticked main-list row (e.g. Bottom) counts as its whole group; items inside an
  // already-ticked group are not added a second time.
  const selectedTotal = useMemo(() => {
    const picked = new Set(selectedItemKeys);
    let total = 0;
    for (const group of bomGroupViews) {
      total += picked.has(`group:${group.def.key}`)
        ? group.total
        : group.items.reduce((sum, item) => sum + (picked.has(item.id) ? item.amount : 0), 0);
    }
    total += picked.has('group:manhole')
      ? live.manholeTotal
      : manHoleItems.reduce((sum, item) => sum + (picked.has(item.id) ? assemblyAmount(item, quotationMaterialRates) : 0), 0);
    total += picked.has('group:dv')
      ? live.dvTotal
      : dvItems.reduce((sum, item) => sum + (picked.has(item.id) ? assemblyAmount(item, quotationMaterialRates) : 0), 0);
    if (picked.has('group:bought')) {
      total += live.boughtTotal;
    } else {
      if (picked.has('gearbox')) total += live.gearboxCost;
      if (picked.has('motor')) total += live.motorCost;
      if (picked.has('hydraulic-motor')) total += live.hydraulicMotorCost;
      if (picked.has('stool')) total += live.stoolCost;
      if (picked.has('seal')) total += live.sealCost;
      total += fixedItems.reduce((sum, item) => sum + (picked.has(`fixed:${item.description}`) ? boughtLineAmount(item) : 0), 0);
    }
    return total;
  }, [selectedItemKeys, bomGroupViews, manHoleItems, dvItems, fixedItems, live, quotationMaterialRates]);
  const hasSelection = selectedItemKeys.length > 0;
  const toggleGroup = (key: string) => setOpenGroup((previous) => (previous === key ? null : key));

  function updateBomItem(itemId: string, patch: Partial<BomItem>) {
    setBom((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        return recalculateItem({ ...it, ...patch }, w.capacity?.label, quotationMaterialRates, w.product);
      }),
    );
  }

  function addBomItem() {
    const newItem: BomItem = {
      id: `b-${Date.now()}`,
      description: 'New Component',
      material: 'SS316',
      weight: 0,
      rate: 0,
      amount: 0,
      category: 'General',
      thickness: 0,
      widthHeight: 0,
      lengthCf: 0,
      qty: 1,
    };
    setBom((prev) => [recalculateItem(newItem, w.capacity?.label, quotationMaterialRates, w.product), ...prev]);
    setExpandedRowId(newItem.id);
  }

  function addFixedCostItem() {
    const description = newCostItemName.trim();
    if (!description) {
      toast.notify('Enter a cost item name first', 'error');
      return;
    }
    if (fixedItems.some((item) => item.description.trim().toLowerCase() === description.toLowerCase())) {
      toast.notify('A cost item with that name already exists', 'error');
      return;
    }
    setFixedItems((previous) => [
      ...previous,
      { description, amount: 0, qty: 1 },
    ]);
    setNewCostItemName('');
  }

  function removeBomItem(itemId: string) {
    const index = bom.findIndex((item) => item.id === itemId);
    const removed = bom[index];
    if (!removed) return;
    setBom((prev) => prev.filter((it) => it.id !== itemId));
    setHasDeletedItem(true);
    toast.undo(`${removed.description} deleted`, () => {
      setBom((prev) => [...prev.slice(0, index), removed, ...prev.slice(index)]);
      setHasDeletedItem(false);
    });
  }

  // Main-list rows (Dish, Bottom, Manhole, Bought Item List …) are selected with a
  // `group:<key>` marker so they can be ticked independently of the items inside them.
  const groupSelected = (key: string) => selectedItemKeys.includes(`group:${key}`);
  const toggleGroupSelection = (key: string) => toggleItemSelection(`group:${key}`);

  function toggleItemSelection(key: string) {
    setSelectedItemKeys((previous) => previous.includes(key)
      ? previous.filter((item) => item !== key)
      : [...previous, key]);
  }

  function removeAssemblyItem(kind: 'dv' | 'manhole', itemId: string) {
    const setItems = kind === 'dv' ? setDvItems : setManHoleItems;
    const items = kind === 'dv' ? dvItems : manHoleItems;
    const index = items.findIndex((item) => item.id === itemId);
    const removed = items[index];
    if (!removed) return;
    setItems((previous) => previous.filter((item) => item.id !== itemId));
    setHasDeletedItem(true);
    toast.undo(`${removed.description} deleted`, () => {
      setItems((previous) => [...previous.slice(0, index), removed, ...previous.slice(index)]);
      setHasDeletedItem(false);
    });
  }

  function removeFixedItem(description: string) {
    const index = fixedItems.findIndex((item) => item.description === description);
    const removed = fixedItems[index];
    if (!removed) return;
    setFixedItems((previous) => previous.filter((item) => item.description !== description));
    setHasDeletedItem(true);
    toast.undo(`${description} deleted`, () => {
      setFixedItems((previous) => [...previous.slice(0, index), removed, ...previous.slice(index)]);
      setHasDeletedItem(false);
    });
  }

  function removeComponent(kind: 'gearbox' | 'motor' | 'hydraulicMotor' | 'stool') {
    const config = {
      gearbox: [gearbox, setGearbox, 'Gearbox'],
      motor: [motor, setMotor, 'Main Motor'],
      hydraulicMotor: [hydraulicMotor, setHydraulicMotor, 'Hydraulic Motor'],
      stool: [stool, setStool, 'Stool'],
    } as const;
    const [removed, setValue, label] = config[kind];
    if (!removed) return;
    setValue(null as never);
    setHasDeletedItem(true);
    toast.undo(`${label} deleted`, () => {
      setValue(removed as never);
      setHasDeletedItem(false);
    });
  }

  function removeSeal() {
    const removed = sealPrice;
    setSealPrice(0);
    setHasDeletedItem(true);
    toast.undo('Double Mechanical Seal deleted', () => {
      setSealPrice(removed);
      setHasDeletedItem(false);
    });
  }

  const hasItemChanges = selectedItemKeys.length > 0 || hasDeletedItem;

  function requestSave(mode: 'update' | 'new') {
    setSaveMode(mode);
    if (hasItemChanges) {
      setCustomSaveName('');
      setSaveNamePrompt(true);
    } else {
      setConfirmSave(true);
    }
  }

  function updateAssemblyMoc(kind: 'dv' | 'manhole', itemId: string, material: string) {
    const setItems = kind === 'dv' ? setDvItems : setManHoleItems;
    setItems((previous) => previous.map((item) => item.id === itemId ? { ...item, material: normalizeMoc(material) } : item));
  }

  function updateFixedItemAmount(description: string, amount: number) {
    setFixedItems((prev) => prev.map((i) => (i.description === description ? { ...i, amount } : i)));
  }

  function updateFixedItemQty(description: string, qty: number) {
    setFixedItems((prev) => prev.map((i) => (i.description === description ? { ...i, qty: Math.max(1, qty) } : i)));
  }

  function renameFixedItem(description: string, newDescription: string) {
    const trimmed = newDescription.trim();
    if (!trimmed) {
      toast.notify('Cost item name cannot be empty', 'error');
      return;
    }
    if (trimmed === description) return;
    setFixedItems((previous) => previous.map((item) => (
      item.description === description ? { ...item, description: trimmed } : item
    )));
    setSelectedItemKeys((previous) => previous.includes(`fixed:${description}`)
      ? [...previous.filter((key) => key !== `fixed:${description}`), `fixed:${trimmed}`]
      : previous);
  }

  function changeSeal(id: string) {
    const next = seals.find((x) => String(x.id) === id) ?? null;
    setSeal(next);
    if (next) setSealPrice(next.price);
  }

  function changeManholeId(id: ManholeId) {
    setManholeId(id);
    setManHoleItems(manholeItems(id));
    setManholeBolt(defaultManholeBolt(id));
  }

  function previewQuotation() {
    const assemblyItems = [...dvItems, ...manHoleItems].map((item) => ({
      description: item.description,
      material: item.material,
      materialType: item.materialType,
      weight: item.weight,
      qty: item.qty,
      rate: rateFor(item.materialType, item.material, quotationMaterialRates),
      amount: assemblyAmount(item, quotationMaterialRates),
    }));
    wizard.set({
      customer: customer ?? undefined,
      motor: motor ?? undefined,
      gearbox: gearbox ?? undefined,
      preview: {
        quotationNo,
        customer,
        items: [
          ...bom.map((item) => ({ description: item.description, material: item.material, materialType: item.category ?? 'PLATE', weight: item.weight, qty: item.qty ?? 1, rate: item.rate, amount: item.amount, thickness: item.thickness })),
          ...assemblyItems,
        ],
        manholeId,
        weight316: live.weight316,
        weight304: live.weight304,
        weight2062: live.weight2062,
        totalWeight: live.totalWeight,
        fabricationTotal: live.fabricationTotal,
        labourTotal: live.labourTotal,
        labourPercent,
        profitPercent,
        profit: live.profit,
        grandTotal: live.grandTotal,
        costRows: [
          ...bomGroupViews.map((group) => ({ label: group.def.label, amount: group.total })),
          { label: 'Manhole', amount: live.manholeTotal },
          { label: 'Discharge Valve', amount: live.dvTotal },
          { label: 'Gearbox', amount: live.gearboxCost },
          { label: 'Main Motor', amount: live.motorCost },
          { label: 'Hydraulic Motor', amount: live.hydraulicMotorCost },
          { label: 'Stool', amount: live.stoolCost },
          { label: 'Mechanical Seal', amount: live.sealCost },
          ...fixedItems.map((item) => ({ label: item.description, amount: item.amount })),
        ],
      },
    });
    navigate('/pdf/preview');
  }

  // `asNew`: true for the "Save as New Quotation" button — always inserts a
  // fresh row (new id, fresh Quotation No. / PI No.) even when editing an
  // existing saved quotation, instead of overwriting it.
  async function saveQuotation(asNew = false, nameOverride?: string) {
    if (!w.product || !w.variation || !w.capacity) return;
    if (!customer?.company_name?.trim()) {
      toast.notify('Enter a client / customer name before saving', 'error');
      return;
    }
    if (poDate !== '' && poNumber.trim() === '') {
      toast.notify('Enter the PO number for this PO date (or clear the date)', 'error');
      return;
    }
    if (poDate > new Date().toISOString().slice(0, 10)) {
      toast.notify('The PO date cannot be in the future', 'error');
      return;
    }
    setSaving(true);
    try {
      let quotationNoToSave = quotationNo;
      if (asNew) {
        // Re-derive fresh numbers from the real saved list so "Save as New"
        // never collides with the quotation it was duplicated from.
        const existing = await quotationRepository.list().catch(() => []);
        const currentFyQuotations = existing.filter((q) => belongsToCurrentFy(q.quotation_no));
        quotationNoToSave = generateQuotationNo(currentFyQuotations.map((q) => ({ quotationNo: q.quotation_no })));
      }
      if (nameOverride?.trim()) quotationNoToSave = nameOverride.trim();
      const payload = buildPayload({
        id: asNew ? undefined : editingId ?? undefined,
        quotationNo: quotationNoToSave,
        poNumber,
        poDate,
        w,
        customer,
        motor,
        gearbox,
        stool,
        seal,
        hydraulicMotor,
        sealPrice,
        fixedItems,
        selectedItemKeys,
        hasDeletedItem,
        manholeBolt,
        dvAccessories,
        manholeId,
        labourPercent,
        profitPercent,
        bom,
        dvItems,
        manHoleItems,
        materialRates: quotationMaterialRates,
        mocRateOverrides,
        live: hasSelection ? { ...live, grandTotal: selectedTotal } : live,
      });
      const result = await quotationRepository.save(payload);
      toast.notify(`Quotation saved — ID ${result.quotation_id}`);
      if (asNew || editingId === null) promptEmail('quotation', result.quotation_id);   // new quotation: open the shared e-mail card
      setConfirmSave(false);
      wizard.set({ draft: undefined });
      navigate('/quotations');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.notify(`Failed to save: ${msg}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return (
      <div className="space-y-4">
        {Array.from({ length: 5 }).map((_, i) => <ShimmerRow key={i} />)}
      </div>
    );
  if (error)
    return <ErrorState message="Couldn't load this quotation." onRetry={() => navigate('/portfolio')} />;

  const volumes = capacityVolumes(w.capacity?.label);

  // Rows of the Bought Item List: the capacity-priced components first (gear box, motors,
  // stool, seal — qty is always 1), then this equipment's own bought-out items from its sheet.
  const boughtRows: BoughtRowSpec[] = [
    {
      key: 'gearbox', label: 'GearBox', qty: 1, amount: live.gearboxCost,
      onAmount: (v) => setGearbox((prev) => (prev ? { ...prev, price: v } : { id: 0, gearbox: '', price: v })),
      selected: selectedItemKeys.includes('gearbox'), onSelect: () => toggleItemSelection('gearbox'), onRemove: () => removeComponent('gearbox'),
    },
    {
      key: 'motor', label: 'Main Motor', qty: 1, amount: live.motorCost,
      onAmount: (v) => setMotor((prev) => (prev ? { ...prev, price: v } : { id: 0, motor_name: '', price: v })),
      selected: selectedItemKeys.includes('motor'), onSelect: () => toggleItemSelection('motor'), onRemove: () => removeComponent('motor'),
    },
    {
      key: 'hydraulic-motor', label: 'Hydraulic Motor (1 HP x 1440 RPM)', qty: 1, amount: live.hydraulicMotorCost,
      onAmount: (v) => setHydraulicMotor((prev) => (prev ? { ...prev, price: v } : { id: 0, motor_name: '', price: v })),
      selected: selectedItemKeys.includes('hydraulic-motor'), onSelect: () => toggleItemSelection('hydraulic-motor'), onRemove: () => removeComponent('hydraulicMotor'),
    },
    {
      key: 'stool', label: 'Stool', qty: 1, amount: live.stoolCost,
      onAmount: (v) => setStool((prev) => (prev ? { ...prev, price: v } : { id: 0, capacity: '', price: v })),
      selected: selectedItemKeys.includes('stool'), onSelect: () => toggleItemSelection('stool'), onRemove: () => removeComponent('stool'),
    },
    {
      key: 'seal', label: 'Double Mechanical Seal', qty: 1, amount: sealPrice,
      onAmount: setSealPrice,
      selected: selectedItemKeys.includes('seal'), onSelect: () => toggleItemSelection('seal'), onRemove: removeSeal,
    },
    ...fixedItems.map((i): BoughtRowSpec => ({
      key: `fixed:${i.description}`, label: i.description, qty: i.qty ?? 1, amount: i.amount,
      onQty: (v) => updateFixedItemQty(i.description, v),
      onAmount: (v) => updateFixedItemAmount(i.description, v),
      onRename: (name) => renameFixedItem(i.description, name),
      selected: selectedItemKeys.includes(`fixed:${i.description}`),
      onSelect: () => toggleItemSelection(`fixed:${i.description}`),
      onRemove: () => removeFixedItem(i.description),
    })),
  ];

  return (
    <div className="space-y-5 animate-fade-in pb-28">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate(-1)}
          className="grid place-items-center h-10 w-10 rounded-xl text-ink-600 hover:bg-ink-100 transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink-900 truncate">{quotationNo}</h2>
          <p className="text-sm text-ink-500">
            {w.product} · {w.designType ? `${w.designType} · ` : ''}{w.variation} · {w.capacity?.label}
          </p>
        </div>
      </div>

      {/* Top summary card */}
      {summaryCollapsed ? (
        <Card className="sticky top-[4.25rem] z-20 px-4 py-2.5 shadow-md">
          <div className="flex items-center gap-3 text-sm">
            <FileText className="h-4 w-4 shrink-0 text-navy-700" />
            <span className="font-semibold text-ink-900">Quotation Summary</span>
            <span className="hidden sm:inline text-ink-500 truncate">{quotationNo} · {w.product} {w.capacity?.label}</span>
            <span className="ml-auto font-bold tabular-nums text-navy-800">{formatCurrency(live.grandTotal)}</span>
            <button
              type="button"
              onClick={() => { summaryHeldOpen.current = true; setSummaryCollapsed(false); }}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-500 hover:bg-ink-100"
              aria-label="Expand quotation summary"
              title="Expand"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </Card>
      ) : (
      <Card className="p-5 sm:p-6 overflow-hidden">
        <SectionTitle
          title="Quotation Summary"
          icon={<FileText className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700">
                <Package className="h-3.5 w-3.5" /> {w.product}
              </span>
              <button
                type="button"
                onClick={() => { summaryHeldOpen.current = false; setSummaryCollapsed(true); }}
                className="grid h-8 w-8 place-items-center rounded-lg text-ink-500 hover:bg-ink-100"
                aria-label="Collapse quotation summary"
                title="Collapse"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          }
        />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          <InfoTile label="Product" value={w.product ?? '—'} />
          {w.designType && <InfoTile label="Design Type" value={w.designType} />}
          <InfoTile label="Variation" value={w.variation ?? '—'} />
          <InfoTile label="Capacity" value={w.capacity?.label ?? '—'} />
          <InfoTile label="Working Volume" value={volumes ? `${volumes.working.toLocaleString('en-IN')} LTR` : '—'} />
          <InfoTile label="Cake Volume" value={volumes ? `${volumes.cake.toLocaleString('en-IN')} LTR` : '—'} />
          <InfoTile label="Date" value={formatDate(new Date().toISOString())} />
          <InfoTile label="Quotation No." value={quotationNo} />
          {isEditMode && (
            <>
              <TextField
                label="PO No."
                value={poNumber}
                onChange={(e) => {
                  const v = e.target.value;
                  setPoNumber(v);
                  // Typing a PO number for the first time fills today's date (editable); clearing the number clears the date.
                  if (v.trim() === '') setPoDate('');
                  else if (poDate === '') setPoDate(new Date().toISOString().slice(0, 10));
                }}
                placeholder="Client's PO number"
              />
              <TextField
                label="PO Date"
                type="date"
                value={poDate}
                max={new Date().toISOString().slice(0, 10)}
                disabled={poNumber.trim() === ''}
                onChange={(e) => setPoDate(e.target.value)}
              />
            </>
          )}
          <InfoTile label="Grand Total" value={formatCurrency(live.grandTotal)} />
        </div>
      </Card>
      )}

      {/* Customer + component selectors */}
      <Card className="p-5 sm:p-6">
        <SectionTitle title="Customer & Components" subtitle="Select the client and equipment components" icon={<Building2 className="h-5 w-5" />} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mt-5">
          <SearchSelect
            label="Company"
            icon={<Building2 className="h-4 w-4" />}
            value={customer?.company_id ? String(customer.company_id) : ''}
            onChange={(v) => setCustomer(companies.find((c) => String(c.company_id) === v) ?? null)}
            options={companies.map((c) => ({ value: String(c.company_id), label: c.company_name, hint: c.location || undefined }))}
            placeholder="Type to search company…"
            recents
          />
          <SelectField
            label="Motor"
            icon={<Cog className="h-4 w-4" />}
            value={motor?.id ? String(motor.id) : ''}
            onChange={(v) => setMotor(motors.find((m) => String(m.id) === v) ?? null)}
            options={motors.map((m) => ({ value: String(m.id), label: `${m.motor_name} — ${formatCurrency(m.price)}` }))}
            placeholder="Select motor"
          />
          <SelectField
            label="Gearbox"
            icon={<CircleDot className="h-4 w-4" />}
            value={gearbox?.id ? String(gearbox.id) : ''}
            onChange={(v) => setGearbox(gearboxes.find((g) => String(g.id) === v) ?? null)}
            options={gearboxes.map((g) => ({ value: String(g.id), label: `${g.gearbox} — ${formatCurrency(g.price)}` }))}
            placeholder="Select gearbox"
          />
          <SelectField
            label="Stool"
            icon={<FlaskConical className="h-4 w-4" />}
            value={stool?.id ? String(stool.id) : ''}
            onChange={(v) => setStool(stools.find((s) => String(s.id) === v) ?? null)}
            options={stools.map((s) => ({ value: String(s.id), label: `${s.capacity} — ${formatCurrency(s.price)}` }))}
            placeholder="Select stool"
          />
          <SelectField
            label="Mechanical Seal"
            icon={<Disc className="h-4 w-4" />}
            value={seal?.id ? String(seal.id) : ''}
            onChange={changeSeal}
            options={seals.map((x) => ({ value: String(x.id), label: `${x.capacity} — ${formatCurrency(x.price)}` }))}
            placeholder="Select seal"
          />
        </div>
        {customer && (
          <div className="mt-4 pt-4 border-t border-ink-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <p className="text-ink-600"><span className="text-ink-400">Location:</span> {customer.location || '—'}</p>
            <p className="text-ink-600"><span className="text-ink-400">Phone:</span> {customer.company_phone || '—'}</p>
            <p className="text-ink-600"><span className="text-ink-400">Email:</span> {customer.company_email || '—'}</p>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,2.2fr)_minmax(320px,0.8fr)] gap-4">
        {/* Cost sheet */}
        <div className="space-y-4">
          <Card className="p-5">
            <SectionTitle
              title="Cost Sheet"
              subtitle="Description & Amount · click a row to expand it"
              icon={<Layers className="h-5 w-5" />}
            />
            {bomWarning && (
              <div className="mt-4 flex items-start gap-3 p-3.5 rounded-xl bg-warning-50 border border-warning-100">
                <AlertTriangle className="h-5 w-5 text-warning-600 shrink-0 mt-0.5" />
                <p className="text-sm text-warning-700">
                  No server BOM template exists for {w.product} · {w.designType ?? 'Standard'} · {w.capacity?.label} yet.
                  Upload its Excel sheet from BOM Upload to load the components.
                </p>
              </div>
            )}
            <div className="mt-4 overflow-x-auto rounded-2xl border border-ink-200/70">
              <table className="w-full text-sm">
                <thead className="bg-navy-50">
                  <tr>
                    <th className="px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Description</th>
                    <th className="w-32 px-3 py-2.5 text-right text-2xs font-semibold text-ink-500 uppercase tracking-wide">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {bomGroupViews.length === 0 && (
                    <tr className="border-t border-ink-100">
                      <td colSpan={2} className="p-0">
                        <EmptyState title="BOM is empty" description="No fabricated components are available for this configuration." />
                      </td>
                    </tr>
                  )}
                  {bomGroupViews.map((group) => {
                    // A "flat" group holding a single row (Dish, Shell, Limpet, Thermowell)
                    // is shown straight on the main list instead of behind an expand arrow.
                    if (group.def.flat && group.items.length === 1) {
                      const item = group.items[0];
                      return (
                        <FlatBomRow
                          key={group.def.key}
                          item={item}
                          label={group.def.label}
                          selected={selectedItemKeys.includes(item.id)}
                          onSelect={() => toggleItemSelection(item.id)}
                          expanded={expandedRowId === item.id}
                          onToggle={() => setExpandedRowId((prev) => (prev === item.id ? null : item.id))}
                          onChange={(patch) => updateBomItem(item.id, patch)}
                          onRemove={() => removeBomItem(item.id)}
                        />
                      );
                    }
                    return (
                      <GroupRow
                        key={group.def.key}
                        label={group.def.label}
                        count={group.items.length}
                        total={group.total}
                        expanded={openGroup === group.def.key}
                        onToggle={() => toggleGroup(group.def.key)}
                        selected={groupSelected(group.def.key)}
                        onSelect={() => toggleGroupSelection(group.def.key)}
                      >
                        <div className="p-3.5 space-y-3">
                          <BomTable
                            items={group.items}
                            expandedId={expandedRowId}
                            onToggle={(itemId) => setExpandedRowId((prev) => (prev === itemId ? null : itemId))}
                            onChange={updateBomItem}
                            onRemove={removeBomItem}
                            selectedKeys={selectedItemKeys}
                            onSelect={toggleItemSelection}
                          />
                        </div>
                      </GroupRow>
                    );
                  })}

                  <GroupRow label="Manhole" total={live.manholeTotal} expanded={openGroup === 'manhole'} onToggle={() => setOpenGroup((p) => (p === 'manhole' ? null : 'manhole'))} selected={groupSelected('manhole')} onSelect={() => toggleGroupSelection('manhole')}>
                    <div className="p-3.5 space-y-3">
                      <div className="flex items-center gap-4">
                        <span className="text-xs font-semibold text-ink-500 uppercase tracking-wide">Manhole ID</span>
                        <div className="flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
                          {MANHOLE_IDS.map((id) => (
                            <label key={id} className="inline-flex items-center gap-1.5 text-sm text-ink-700 cursor-pointer">
                              <input
                                type="radio"
                                name="manhole-id"
                                value={id}
                                checked={manholeId === id}
                                onChange={() => changeManholeId(id)}
                                className="accent-steel-500"
                              />
                              {id} ID
                            </label>
                          ))}
                        </div>
                      </div>
                      <AssemblyMiniTable items={manHoleItems} rates={quotationMaterialRates} selectedKeys={selectedItemKeys} onSelect={toggleItemSelection} onRemove={(itemId) => removeAssemblyItem('manhole', itemId)} onMocChange={(itemId, material) => updateAssemblyMoc('manhole', itemId, material)} />
                      <LengthQtyRow rows={[{
                        label: 'I Bolt For Manhole',
                        spec: manholeBolt,
                        amount: live.manholeBoltAmount,
                        onChange: setManholeBolt,
                      }]} />
                    </div>
                  </GroupRow>

                  <GroupRow label="Discharge Valve" total={live.dvTotal} expanded={openGroup === 'dv'} onToggle={() => setOpenGroup((p) => (p === 'dv' ? null : 'dv'))} selected={groupSelected('dv')} onSelect={() => toggleGroupSelection('dv')}>
                    <div className="p-3.5 space-y-3">
                      <AssemblyMiniTable items={dvItems} rates={quotationMaterialRates} selectedKeys={selectedItemKeys} onSelect={toggleItemSelection} onRemove={(itemId) => removeAssemblyItem('dv', itemId)} onMocChange={(itemId, material) => updateAssemblyMoc('dv', itemId, material)} />
                      <LengthQtyRow rows={[
                        {
                          label: 'I Bolt For Discharge Valve',
                          spec: dvAccessories.bolt,
                          amount: live.dvBoltAmount,
                          onChange: (bolt) => setDvAccessories((previous) => ({ ...previous, bolt })),
                        },
                        {
                          label: 'DV Hose Pipe',
                          spec: dvAccessories.hosePipe,
                          amount: live.dvHosePipeAmount,
                          onChange: (hosePipe) => setDvAccessories((previous) => ({ ...previous, hosePipe })),
                        },
                      ]} />
                    </div>
                  </GroupRow>

                  <GroupRow label="Bought Item List" count={boughtRows.length} total={live.boughtTotal} expanded={openGroup === 'bought'} onToggle={() => toggleGroup('bought')} selected={groupSelected('bought')} onSelect={() => toggleGroupSelection('bought')}>
                    <div className="p-3.5 space-y-3">
                      {boughtSource === 'legacy' && (
                        <div className="flex items-start gap-3 p-3 rounded-xl bg-warning-50 border border-warning-100">
                          <AlertTriangle className="h-4 w-4 text-warning-600 shrink-0 mt-0.5" />
                          <p className="text-xs text-warning-700">
                            No bought-out items have been uploaded for this configuration yet, so the default list is shown.
                            Upload its Excel sheet from BOM Upload to load this equipment's own list.
                          </p>
                        </div>
                      )}
                      <BoughtItemsTable rows={boughtRows} />
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="block flex-1 min-w-52">
                          <span className="mb-1 block text-2xs font-medium text-ink-500">Cost item name</span>
                          <input value={newCostItemName} onChange={(e) => setNewCostItemName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addFixedCostItem(); }} placeholder="e.g. Rotary Union" className="h-9 w-full rounded-xl border border-ink-200 bg-white px-3 text-sm outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20" />
                        </label>
                        <Button size="sm" variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={addFixedCostItem}>
                          Add Cost Item
                        </Button>
                      </div>
                    </div>
                  </GroupRow>

                  <tr className="border-t-2 border-ink-200">
                    <td className="px-3 py-3 font-bold text-navy-800">Fabrication Total</td>
                    <td className="px-3 py-3 text-right font-bold text-navy-800 tabular-nums">{formatCurrency(live.fabricationTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        {/* Pinned summary panel */}
        <div>
          <div className="xl:sticky xl:top-20 space-y-4">
            <Card className="p-5">
              <h3 className="mb-1 text-sm font-semibold text-ink-900">MOC Rates</h3>
              <p className="mb-2 text-2xs text-ink-400">Quotation-specific material rates per kg</p>
              {MOC_OPTIONS.map((moc) => (
                <div key={moc} className="flex items-center justify-between border-t border-ink-100 py-2.5">
                  <label htmlFor={`moc-rate-${moc}`} className="text-sm text-ink-600">{moc}</label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-ink-400">₹</span>
                    <input
                      id={`moc-rate-${moc}`}
                      type="number"
                      min="0"
                      step="1"
                      value={rateFor('LIMPET', moc, quotationMaterialRates)}
                      onChange={(event) => setMocRateOverrides((previous) => ({
                        ...previous,
                        [moc]: Math.round(Number(event.target.value) || 0),
                      }))}
                      className="h-8 w-28 rounded-lg border border-ink-200 bg-white px-2 text-right text-sm tabular-nums outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
                    />
                    <span className="text-xs text-ink-400">/kg</span>
                  </div>
                </div>
              ))}
            </Card>

            <Card className="p-5">
              <h3 className="text-sm font-semibold text-ink-900 mb-1">Cost Breakdown</h3>
              <p className="text-2xs text-ink-400 mb-3">Live calculation</p>
              <SummaryRow label="Total Weight (incl. 5% scrap)" value={formatWeight(live.totalWeight)} />
              <SummaryRow label="Fabrication Total" value={formatCurrency(live.fabricationTotal)} />
              <EditableSummaryPercent label="Labour" percent={labourPercent} amount={live.labourTotal} onChange={setLabourPercent} />
              <EditableSummaryPercent label="Profit" percent={profitPercent} amount={live.profit} onChange={setProfitPercent} />
              {hasSelection
                ? <SummaryRow label="Selected Total" value={formatCurrency(selectedTotal)} emphasis />
                : <SummaryRow label="Grand Total" value={formatCurrency(live.grandTotal)} emphasis />}
            </Card>

            <Card className="p-5 space-y-2.5">
              <Button
                fullWidth leftIcon={<Save className="h-4 w-4" />}
                onClick={() => requestSave('update')}
              >
                Save Quotation
              </Button>
              {isEditMode && (
                <Button
                  fullWidth variant="outline" leftIcon={<Save className="h-4 w-4" />}
                  onClick={() => requestSave('new')}
                >
                  Save as New Quotation
                </Button>
              )}
              <Button fullWidth variant="outline" leftIcon={<FileDown className="h-4 w-4" />} onClick={previewQuotation}>
                Preview PDF
              </Button>
            </Card>
          </div>
        </div>
      </div>

      {/* Sticky footer totals */}
      <div className="fixed bottom-0 left-0 lg:left-72 right-0 z-30 glass border-t border-white/60 px-4 sm:px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-thin">
            <FooterStat icon={<Scale className="h-4 w-4" />} label="Weight + 5% scrap" value={formatWeight(live.totalWeight)} />
            {!hasSelection && (
              <>
                <FooterStat icon={<Layers className="h-4 w-4" />} label="Fabrication" value={formatCurrency(live.fabricationTotal)} />
                <FooterStat icon={<IndianRupee className="h-4 w-4" />} label="Labour" value={formatCurrency(live.labourTotal)} />
                <FooterStat icon={<IndianRupee className="h-4 w-4" />} label="Profit" value={formatCurrency(live.profit)} />
              </>
            )}
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <p className="text-2xs text-ink-500 uppercase tracking-wide">{hasSelection ? 'Selected Total' : 'Grand Total'}</p>
              <p className="text-lg sm:text-xl font-bold text-navy-800 tabular-nums">{formatCurrency(hasSelection ? selectedTotal : live.grandTotal)}</p>
            </div>
            {isEditMode && (
              <Button
                size="sm" variant="outline" leftIcon={<Save className="h-4 w-4" />}
                onClick={() => requestSave('new')}
              >
                <span className="hidden sm:inline">Save as New</span>
              </Button>
            )}
            <Button size="sm" leftIcon={<Save className="h-4 w-4" />} onClick={() => requestSave('update')}>
              Save
            </Button>
          </div>
        </div>
      </div>

      <LoadingOverlay visible={saving} label="Saving quotation…" />
      <ConfirmDialog
        open={saveNamePrompt}
        title="Save quotation as"
        description={<TextField autoFocus value={customSaveName} onChange={(e) => setCustomSaveName(e.target.value)} placeholder="Enter a name for this quotation" />}
        confirmLabel="Continue"
        onConfirm={() => {
          if (!customSaveName.trim()) { toast.notify('Enter a quotation name before saving', 'error'); return; }
          setSaveNamePrompt(false);
          setConfirmSave(true);
        }}
        onCancel={() => setSaveNamePrompt(false)}
      />
      <ConfirmDialog
        open={confirmSave}
        title={saveMode === 'new' ? 'Save as a new quotation?' : 'Save quotation?'}
        description={
          saveMode === 'new'
            ? "This will save a brand-new quotation (a new Quotation No. and PI No.) via save_quotation.php, leaving the quotation you're editing untouched."
            : "This will persist the quotation and its BOM items to the database via save_quotation.php."
        }
        confirmLabel="Save"
        loading={saving}
        onConfirm={() => saveQuotation(saveMode === 'new', hasItemChanges ? customSaveName : undefined)}
        onCancel={() => setConfirmSave(false)}
      />
    </div>
  );
}

// Length/quantity-priced accessories are not weight/rate items.
function LengthQtyRow({
  rows,
}: { rows: { label: string; spec: ManholeBoltSpec; amount: number; onChange: (spec: ManholeBoltSpec) => void }[] }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-ink-200/70">
      <table className="w-full text-sm">
        <thead className="bg-navy-50">
          <tr>
            <th className="px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Description</th>
            <th className="w-28 px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Length / CF</th>
            <th className="w-20 px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Qty</th>
            <th className="w-28 px-3 py-2.5 text-right text-2xs font-semibold text-ink-500 uppercase tracking-wide">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, spec, amount, onChange }) => (
            <tr key={label} className="border-t border-ink-100">
              <td className="px-3 py-2.5 font-medium text-ink-800">{label}</td>
              <td className="px-3 py-2.5">
                <input
                  type="number"
                  value={spec.length}
                  onChange={(e) => onChange({ ...spec, length: Number(e.target.value) || 0 })}
                  className="h-8 w-full rounded-lg border border-ink-200 bg-white px-2 text-xs tabular-nums"
                />
              </td>
              <td className="px-3 py-2.5">
                <input
                  type="number"
                  value={spec.qty}
                  onChange={(e) => onChange({ ...spec, qty: Number(e.target.value) || 0 })}
                  className="h-8 w-full rounded-lg border border-ink-200 bg-white px-2 text-xs tabular-nums"
                />
              </td>
              <td className="px-3 py-2.5 text-right font-bold text-navy-800 tabular-nums">{formatCurrency(amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Bare Select/Description/MOC/Amount table used inside a GroupRow's expanded
// panel — no Card/title wrapper since the outer Cost Sheet card already has one.
function AssemblyMiniTable({
  items, rates, selectedKeys, onSelect, onRemove, onMocChange,
}: { items: AssemblyItem[]; rates: MaterialRate[]; selectedKeys: string[]; onSelect: (key: string) => void; onRemove: (id: string) => void; onMocChange: (id: string, moc: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-ink-200/70">
      <table className="w-full text-sm">
        <thead className="bg-navy-50">
          <tr>
            <th className="w-20 px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Select</th>
            <th className="px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Description</th>
            <th className="w-32 px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">MOC</th>
            <th className="w-28 px-3 py-2.5 text-right text-2xs font-semibold text-ink-500 uppercase tracking-wide">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-t border-ink-100">
              <td className="px-3 py-2.5"><input type="checkbox" checked={selectedKeys.includes(item.id)} onChange={() => onSelect(item.id)} aria-label={`Select ${item.description}`} className="h-4 w-4 accent-steel-500" /></td>
              <td className="px-3 py-2.5 font-medium text-ink-800">{item.description}</td>
              <td className="px-3 py-2.5">
                <select
                  value={item.material}
                  onChange={(e) => onMocChange(item.id, e.target.value)}
                  className="h-8 w-full rounded-lg border border-ink-200 bg-white px-2 text-xs"
                >
                  {MOC_OPTIONS.map((moc) => <option key={moc}>{moc}</option>)}
                </select>
              </td>
              <td className="px-3 py-2.5 text-right font-bold text-navy-800 tabular-nums"><span>{formatCurrency(assemblyAmount(item, rates))}</span><button type="button" onClick={() => onRemove(item.id)} aria-label={`Delete ${item.description}`} className="ml-2 p-1 text-ink-400 hover:text-danger-600"><Trash2 className="h-4 w-4" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A collapsible row in the outer 2-column (Description / Amount) cost sheet.
// Clicking the row toggles a full-width panel underneath with the group's
// own itemized table (Vessel's BOM table, or Manhole/DV's mini table).
function GroupRow({
  label, count, total, expanded, onToggle, selected, onSelect, children,
}: {
  label: string; count?: number; total: number; expanded: boolean; onToggle: () => void;
  selected: boolean; onSelect: () => void; children: React.ReactNode;
}) {
  return (
    <>
      <tr className="border-t border-ink-100 cursor-pointer hover:bg-ink-50/60" onClick={onToggle}>
        <td className="px-3 py-2.5 font-semibold text-ink-800">
          <span className="inline-flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={selected}
              onChange={onSelect}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${label}`}
              className="h-4 w-4 accent-steel-500"
            />
            {expanded ? <ChevronDown className="h-4 w-4 text-ink-400" /> : <ChevronRight className="h-4 w-4 text-ink-400" />}
            {label}
            {count !== undefined && <span className="text-2xs font-medium text-ink-400">({count})</span>}
          </span>
        </td>
        <td className="px-3 py-2.5 text-right font-bold text-navy-800 tabular-nums">{formatCurrency(total)}</td>
      </tr>
      {expanded && (
        <tr className="border-t border-ink-100 bg-ink-50/40">
          <td colSpan={2} className="p-0">{children}</td>
        </tr>
      )}
    </>
  );
}

interface BoughtRowSpec {
  key: string;
  label: string;
  qty: number;
  amount: number;
  onAmount: (v: number) => void;
  onQty?: (v: number) => void;
  onRename?: (label: string) => void;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}

// Bought Item List table: every row has an editable amount (same as the Flutter app's
// per-page editable price cells); qty is editable for sheet items and fixed at 1 for the
// capacity-priced components. Long bought-out names wrap instead of being cut off.
function BoughtItemsTable({ rows }: { rows: BoughtRowSpec[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-ink-200/70">
      <table className="w-full text-sm">
        <thead className="bg-navy-50">
          <tr>
            <th className="w-20 px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Select</th>
            <th className="px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Description</th>
            <th className="w-20 px-3 py-2.5 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Qty</th>
            <th className="w-40 px-3 py-2.5 text-right text-2xs font-semibold text-ink-500 uppercase tracking-wide">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => <BoughtRow key={row.key} row={row} />)}
        </tbody>
      </table>
    </div>
  );
}

function BoughtRow({ row }: { row: BoughtRowSpec }) {
  const { label, onRename } = row;
  const [editingLabel, setEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState(label);

  function saveLabel() {
    setEditingLabel(false);
    onRename?.(draftLabel);
  }

  return (
    <tr className="border-t border-ink-100 align-top">
      <td className="px-3 py-2.5">
        <input type="checkbox" checked={row.selected} onChange={row.onSelect} aria-label={`Select ${label}`} className="h-4 w-4 accent-steel-500" />
      </td>
      <td className="px-3 py-2.5 text-ink-700">
        <div className="flex items-start gap-2">
          {editingLabel ? (
            <input
              autoFocus
              value={draftLabel}
              onChange={(event) => setDraftLabel(event.target.value)}
              onBlur={saveLabel}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              aria-label={`Edit description for ${label}`}
              className="h-8 min-w-0 flex-1 rounded-lg border border-ink-200 bg-white px-2 text-sm outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
            />
          ) : <span className="min-w-0 break-words">{label}</span>}
          {onRename && !editingLabel && (
            <button
              type="button"
              onClick={() => { setDraftLabel(label); setEditingLabel(true); }}
              aria-label={`Edit description for ${label}`}
              className="p-1 text-ink-400 hover:text-steel-600 shrink-0"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={row.onRemove} aria-label={`Delete ${label}`} className="p-1 text-ink-400 hover:text-danger-600 shrink-0"><Trash2 className="h-4 w-4" /></button>
        </div>
      </td>
      <td className="px-3 py-2.5">
        {row.onQty ? (
          <input
            type="number"
            min={1}
            value={row.qty}
            onChange={(e) => row.onQty?.(Number(e.target.value) || 1)}
            aria-label={`Quantity for ${label}`}
            className="h-8 w-full rounded-lg border border-ink-200 bg-white px-2 text-xs tabular-nums outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
          />
        ) : <span className="text-xs tabular-nums text-ink-500">{row.qty}</span>}
      </td>
      <td className="px-3 py-2.5 text-right">
        <input
          type="number"
          value={row.amount}
          onChange={(e) => row.onAmount(Number(e.target.value) || 0)}
          className="w-32 h-8 text-right rounded-lg border border-ink-200 bg-white px-2 text-sm tabular-nums outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
        />
      </td>
    </tr>
  );
}

// Editable "Labour %" / "Profit %" row for the Cost Breakdown summary panel —
// shows the resulting ₹ amount next to an editable percentage input.
function EditableSummaryPercent({
  label, percent, amount, onChange,
}: { label: string; percent: number; amount: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-sm text-ink-600 inline-flex items-center gap-1.5">
        {label}
        <input
          type="number"
          value={percent}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
          className="w-14 h-7 text-right rounded-lg border border-ink-200 bg-white px-1.5 text-xs font-semibold tabular-nums outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
        />
        <span className="text-ink-400">%</span>
      </span>
      <span className="tabular-nums text-sm font-semibold text-ink-800">{formatCurrency(amount)}</span>
    </div>
  );
}

function FooterStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 shrink-0">
      <span className="text-ink-400">{icon}</span>
      <div>
        <p className="text-2xs text-ink-400 uppercase tracking-wide">{label}</p>
        <p className="text-sm font-semibold text-ink-800 tabular-nums">{value}</p>
      </div>
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  icon: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
}

function SelectField({ label, icon, value, onChange, options, placeholder }: SelectFieldProps) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-ink-600 mb-1.5">{label}</span>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400">{icon}</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-11 pl-10 pr-9 rounded-2xl bg-white border border-ink-200 text-sm text-ink-800 outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20 appearance-none cursor-pointer"
        >
          <option value="" disabled hidden>{placeholder}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400 pointer-events-none" />
      </div>
    </label>
  );
}

interface BomTableProps {
  items: BomItem[];
  expandedId: string | null;
  onToggle: (itemId: string) => void;
  onChange: (itemId: string, patch: Partial<BomItem>) => void;
  onRemove: (itemId: string) => void;
  selectedKeys: string[];
  onSelect: (itemId: string) => void;
}

function BomTable({ items, expandedId, onToggle, onChange, onRemove, selectedKeys, onSelect }: BomTableProps) {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-ink-200/70">
      <table className="w-full table-fixed text-sm">
        <thead className="bg-navy-50">
          <tr>
            <th className="w-11 px-1.5 py-2 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Select</th>
            <th className="px-1.5 py-2 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">Description</th>
            <th className="w-24 px-1.5 py-2 text-left text-2xs font-semibold text-ink-500 uppercase tracking-wide">MOC</th>
            <th className="w-24 px-1.5 py-2 text-right text-2xs font-semibold text-ink-500 uppercase tracking-wide">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const isExpanded = expandedId === item.id;
            return (
              <BomRow
                key={item.id}
                item={item}
                selected={selectedKeys.includes(item.id)}
                onSelect={() => onSelect(item.id)}
                expanded={isExpanded}
                onToggle={() => onToggle(item.id)}
                onChange={(patch) => onChange(item.id, patch)}
                onRemove={() => onRemove(item.id)}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BomRow({
  item, selected, onSelect, expanded, onToggle, onChange, onRemove,
}: {
  item: BomItem; expanded: boolean;
  selected: boolean; onSelect: () => void;
  onToggle: () => void; onChange: (patch: Partial<BomItem>) => void; onRemove: () => void;
}) {
  return (
    <>
      <tr className="border-t border-ink-100 cursor-pointer hover:bg-ink-50/60 whitespace-nowrap" onClick={onToggle}>
        <td className="w-11 px-1.5 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${item.description}`} className="h-3.5 w-3.5 accent-steel-500" /></td>
        <td className="overflow-hidden px-1.5 py-2 font-medium text-ink-800 whitespace-nowrap">
          <span className="inline-flex max-w-full items-center gap-1.5">
            {expanded ? <ChevronDown className="h-3 w-3 shrink-0 text-ink-400" /> : <ChevronRight className="h-3 w-3 shrink-0 text-ink-400" />}
            {item.description}
          </span>
        </td>
        <td className="px-1.5 py-2" onClick={(e) => e.stopPropagation()}>
          <select
            value={item.material}
            onChange={(e) => onChange({ material: e.target.value })}
            className="h-7 w-full rounded-lg border border-ink-200 bg-white px-1 text-2xs"
          >
            {MOC_OPTIONS.map((moc) => <option key={moc}>{moc}</option>)}
          </select>
        </td>
        <td className="w-24 px-1.5 py-2 text-right font-bold text-navy-800 tabular-nums whitespace-nowrap">
          <span>{formatCurrency(item.amount)}</span>
          <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }} aria-label={`Delete ${item.description}`} className="ml-0.5 p-0.5 text-ink-400 hover:text-danger-600">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-ink-100 bg-ink-50/40">
          <td colSpan={4} className="px-3.5 pb-3.5 pt-3">
            <BomEditPanel item={item} onChange={onChange} onRemove={onRemove} />
          </td>
        </tr>
      )}
    </>
  );
}

// The edit fields shown when a BOM row is expanded — shared by rows inside a group
// table (BomRow) and rows shown directly on the main list (FlatBomRow).
function BomEditPanel({
  item, onChange, onRemove, showMoc = false,
}: { item: BomItem; onChange: (patch: Partial<BomItem>) => void; onRemove: () => void; showMoc?: boolean }) {
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {showMoc && <ChoiceField label="MOC" value={item.material} options={MOC_OPTIONS} onChange={(material) => onChange({ material })} />}
        <EditField label="Description" value={item.description} onChange={(v) => onChange({ description: v })} />
        <ChoiceField label="Material type" value={item.category ?? 'PLATE'} options={MATERIAL_TYPE_OPTIONS} onChange={(category) => onChange({ category })} />
        <EditField label="Thickness (mm)" type="number" value={String(item.thickness ?? 0)} onChange={(v) => onChange({ thickness: Number(v) || 0 })} />
        <EditField label="Width / height (mm)" type="number" value={String(item.widthHeight ?? 0)} onChange={(v) => onChange({ widthHeight: Number(v) || 0 })} />
        <EditField label="Length / C.F. (mm)" type="number" value={String(item.lengthCf ?? 0)} onChange={(v) => onChange({ lengthCf: Number(v) || 0 })} />
        <EditField label="Quantity" type="number" value={String(item.qty ?? 1)} onChange={(v) => onChange({ qty: Number(v) || 1 })} />
        <EditField label="Pipe size" value={item.size ?? ''} onChange={(v) => onChange({ size: v })} />
        <EditField label="Schedule" value={item.schedule ?? ''} onChange={(v) => onChange({ schedule: v })} />
        <EditField label="Rate (₹)" type="number" value={String(item.rate)} onChange={(v) => onChange({ rate: Number(v) || 0 })} />
        <div className="col-span-2 sm:col-span-4 flex items-center justify-between">
          <button onClick={onRemove} className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger-600 hover:text-danger-700 px-2.5 py-1.5 rounded-lg hover:bg-danger-50 transition-colors">
            <Trash2 className="h-3.5 w-3.5" /> Remove item
          </button>
          <div className="text-right">
            <p className="text-2xs text-ink-400">Weight</p>
            <p className="text-sm font-bold text-navy-800 tabular-nums">{formatWeight(item.weight)}</p>
          </div>
        </div>
      </div>
    </>
  );
}

// A single-item group (Dish, Shell, Limpet, Thermowell …) shown directly on the main
// list: select box, name, amount and delete are all on the row; click it to edit the item.
function FlatBomRow({
  item, label, selected, onSelect, expanded, onToggle, onChange, onRemove,
}: {
  item: BomItem; label: string; expanded: boolean;
  selected: boolean; onSelect: () => void;
  onToggle: () => void; onChange: (patch: Partial<BomItem>) => void; onRemove: () => void;
}) {
  return (
    <>
      <tr className="border-t border-ink-100 cursor-pointer hover:bg-ink-50/60" onClick={onToggle}>
        <td className="px-3 py-2.5 font-semibold text-ink-800">
          <span className="inline-flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={selected}
              onChange={onSelect}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${label}`}
              className="h-4 w-4 accent-steel-500"
            />
            {expanded ? <ChevronDown className="h-4 w-4 text-ink-400" /> : <ChevronRight className="h-4 w-4 text-ink-400" />}
            {label}
          </span>
        </td>
        <td className="px-3 py-2.5 text-right font-bold text-navy-800 tabular-nums whitespace-nowrap">
          <span>{formatCurrency(item.amount)}</span>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            aria-label={`Delete ${item.description}`}
            className="ml-2 p-1 text-ink-400 hover:text-danger-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-ink-100 bg-ink-50/40">
          <td colSpan={2} className="px-3.5 pb-3.5 pt-3">
            <BomEditPanel item={item} onChange={onChange} onRemove={onRemove} showMoc />
          </td>
        </tr>
      )}
    </>
  );
}

function ChoiceField({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="block text-2xs font-medium text-ink-500 mb-1">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full h-9 px-2 rounded-xl bg-white border border-ink-200 text-sm text-ink-800">
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}

function EditField({
  label, value, onChange, type = 'text',
}: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <label className="block">
      <span className="block text-2xs font-medium text-ink-500 mb-1">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-9 px-3 rounded-xl bg-white border border-ink-200 text-sm text-ink-800 outline-none focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
      />
    </label>
  );
}

// Maps a server BOM template row to the UI BomItem shape.
// The table columns vary; we read common names defensively.
function bomTemplateRowToBomItem(row: BomTemplateRow, index: number): BomItem {
  const str = (k: string) => (row[k] != null ? String(row[k]) : '');
  const num = (k: string) => {
    const v = row[k];
    return typeof v === 'number' ? v : Number(str(k)) || 0;
  };
  const weight = num('weight') || num('Weight') || 0;
  const rate = num('rate') || num('Rate') || num('price') || 0;
  const description = str('description') || str('Description') || str('part') || `Component ${index + 1}`;
  const material = normalizeMoc(str('material') || str('moc') || str('Material') || 'SS316');
  const item: BomItem = {
    id: `b-${index}-${Date.now()}`,
    description,
    material,
    weight,
    rate,
    amount: weight * rate,
    category: str('category') || str('material_type') || undefined,
    thickness: num('thickness'),
    widthHeight: num('width_id'),
    lengthCf: num('length_cf'),
    qty: num('qty') || 1,
    size: str('size'),
    schedule: str('schedule'),
  };
  return item;
}

/** Applies known capacity-specific inputs without guessing values for other capacities. */
function applyCapacityBomDefaults(
  items: BomItem[], capacity: string | undefined, rates: MaterialRate[], product?: string,
): BomItem[] {
  const beamWeight = iBeamWeight(capacity);
  const bladeHub = bladeHubItems(capacity)[0];
  const hasIBeam = items.some((item) => /\bI[ -]?BEAM\b/i.test(item.description));
  const hasBladeHub = items.some((item) => item.description.trim().toUpperCase() === 'BLADE HUB');
  const withDefaults = items.map((item) => {
    const iBeam = /\bI[ -]?BEAM\b/i.test(item.description);
    const next = isLimpetItem(item)
      ? { ...item, category: 'LIMPET' }
      : iBeam && beamWeight !== null ? { ...item, weight: beamWeight }
        : item;
    return recalculateItem(next, capacity, rates, product);
  });

  if (beamWeight !== null && !hasIBeam) {
    withDefaults.push(recalculateItem({
      id: `b-i-beam-${Date.now()}`,
      description: 'I BEAM',
      material: 'IS 2062',
      weight: beamWeight,
      rate: 0,
      amount: 0,
      category: 'PLATE',
      qty: 1,
    }, capacity, rates, product));
  }
  if (bladeHub && !hasBladeHub) {
    withDefaults.push(recalculateItem({
      id: `b-blade-hub-${Date.now()}`,
      description: bladeHub.description,
      material: bladeHub.material,
      weight: bladeHub.weight,
      rate: 0,
      amount: 0,
      category: bladeHub.materialType,
      qty: bladeHub.qty,
    }, capacity, rates, product));
  }
  return withDefaults;
}

// Builds the exact payload expected by save_quotation.php.
function buildPayload(args: {
  id?: number;
  quotationNo: string;
  poNumber: string;
  poDate: string;
  w: { product?: string; designType?: string; variation?: string; capacity?: { label: string } };
  customer: Company | null;
  motor: MotorPrice | null;
  gearbox: GearboxPrice | null;
  stool: StoolPrice | null;
  seal: SealPrice | null;
  hydraulicMotor: MotorPrice | null;
  sealPrice: number;
  fixedItems: BoughtItem[];
  selectedItemKeys: string[];
  hasDeletedItem: boolean;
  manholeBolt: ManholeBoltSpec;
  dvAccessories: DischargeValveAccessorySpecs;
  manholeId: ManholeId;
  labourPercent: number;
  profitPercent: number;
  bom: BomItem[];
  dvItems: AssemblyItem[];
  manHoleItems: AssemblyItem[];
  materialRates: MaterialRate[];
  mocRateOverrides: MocRateOverrides;
  live: { dvTotal: number; manholeTotal: number; fabricationTotal: number; profit: number; grandTotal: number };
}): QuotationPayload {
  const {
    id, quotationNo, poNumber, poDate, w, customer, motor, gearbox, stool, seal, hydraulicMotor, sealPrice,
    fixedItems, selectedItemKeys, hasDeletedItem, manholeBolt, dvAccessories, manholeId, labourPercent, profitPercent,
    bom, dvItems, manHoleItems, materialRates, mocRateOverrides, live,
  } = args;
  const items: QuotationItemPayload[] = [
    ...bom.map((b) => ({
      description: b.description,
      moc: b.material,
      material_type: b.category ?? b.material,
      thickness: b.thickness ?? 0,
      weight: b.weight,
      qty: b.qty ?? 1,
      rate: b.rate,
      amount: b.amount,
      group: 'BOM' as const,
    })),
    ...dvItems.map((item) => ({
      description: item.description,
      moc: item.material,
      material_type: item.materialType,
      thickness: 0,
      weight: item.weight,
      qty: item.qty,
      rate: rateFor(item.materialType, item.material, materialRates),
      amount: assemblyAmount(item, materialRates),
      group: 'DV' as const,
    })),
    ...manHoleItems.map((item) => ({
      description: item.description,
      moc: item.material,
      material_type: item.materialType,
      thickness: 0,
      weight: item.weight,
      qty: item.qty,
      rate: rateFor(item.materialType, item.material, materialRates),
      amount: assemblyAmount(item, materialRates),
      group: 'MANHOLE' as const,
    })),
    // save_quotation.php has no dedicated columns for these — persist them as
    // extra item rows so the totals in shell_total/grand_total are traceable.
    {
      description: 'Hydraulic Motor (1 HP x 1440 RPM)', moc: '', material_type: 'ACCESSORY',
      thickness: 0, weight: 0, qty: 1, rate: hydraulicMotor?.price ?? 0, amount: hydraulicMotor?.price ?? 0,
      group: 'FIXED' as const,
    },
    {
      description: 'Double Mechanical Seal', moc: '', material_type: 'ACCESSORY',
      thickness: 0, weight: 0, qty: 1, rate: sealPrice, amount: sealPrice,
      group: 'FIXED' as const,
    },
    {
      description: 'I Bolt For Manhole', moc: '', material_type: 'ACCESSORY',
      thickness: 0, weight: manholeBolt.length, qty: manholeBolt.qty,
      rate: manholeBolt.length, amount: manholeBolt.length * manholeBolt.qty,
      group: 'FIXED' as const,
    },
    {
      description: 'I Bolt For Discharge Valve', moc: '', material_type: 'ACCESSORY',
      thickness: 0, weight: dvAccessories.bolt.length, qty: dvAccessories.bolt.qty,
      rate: dvAccessories.bolt.length, amount: dvAccessories.bolt.length * dvAccessories.bolt.qty,
      group: 'FIXED' as const,
    },
    {
      description: 'DV Hose Pipe', moc: '', material_type: 'ACCESSORY',
      thickness: 0, weight: dvAccessories.hosePipe.length, qty: dvAccessories.hosePipe.qty,
      rate: dvAccessories.hosePipe.length, amount: dvAccessories.hosePipe.length * dvAccessories.hosePipe.qty,
      group: 'FIXED' as const,
    },
    ...fixedItems.map((i) => ({
      description: i.description, moc: '', material_type: 'ACCESSORY',
      thickness: 0, weight: 0, qty: i.qty ?? 1, rate: i.amount, amount: boughtLineAmount(i),
      group: 'FIXED' as const,
    })),
  ];
  return {
    id,
    quotation_no: quotationNo,
    po_number: poNumber,
    po_date: poNumber.trim() !== '' && poDate !== '' ? poDate : null,
    quotation_date: new Date().toISOString().slice(0, 10),
    product: w.product ?? '',
    design_type: w.designType ?? '',
    variation: w.variation ?? '',
    capacity: w.capacity?.label ?? '',
    client_name: customer?.company_name ?? '',
    client_location: customer?.location ?? '',
    client_phone: customer?.company_phone ?? '',
    client_email: customer?.company_email ?? '',
    motor_name: motor?.motor_name ?? '',
    motor_price: motor?.price ?? 0,
    gearbox_name: gearbox?.gearbox ?? '',
    gearbox_price: gearbox?.price ?? 0,
    stool_price: stool?.price ?? 0,
    ss316_rate: rateFor('LIMPET', 'SS 316', materialRates),
    ss304_rate: rateFor('LIMPET', 'SS 304', materialRates),
    is2062_rate: rateFor('LIMPET', 'IS 2062', materialRates),
    dv_total: live.dvTotal,
    manhole_total: live.manholeTotal,
    // No "profit" column exists on quotation_anfd — reusing the unused
    // leg_total column to persist it rather than losing it on save.
    leg_total: live.profit,
    shell_total: live.fabricationTotal,
    meta: {
      manholeId, manholeBolt, dvAccessories, sealPrice, sealName: seal?.capacity ?? '', labourPercent, profitPercent,
      hydraulicMotorName: hydraulicMotor?.motor_name ?? '',
      fixedItems, selectedItemKeys, hasDeletedItem,
      mocRateOverrides,
    },
    grand_total: live.grandTotal,
    items,
  };
}
