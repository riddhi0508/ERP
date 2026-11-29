import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ProductCode, DesignType, Variation, CapacityOption, Company, MotorPrice, GearboxPrice } from '@/models';

export interface QuotationPreviewItem {
  description: string;
  material: string;
  materialType: string;
  weight: number;
  qty: number;
  rate: number;
  amount: number;
  thickness?: number;
}

export interface QuotationPreview {
  quotationNo: string;
  customer: Company | null;
  items: QuotationPreviewItem[];
  weight316: number;
  weight304: number;
  weight2062: number;
  totalWeight: number;
  fabricationTotal: number;
  labourTotal: number;
  labourPercent?: number;
  profitPercent: number;
  profit: number;
  grandTotal: number;
  costRows: { label: string; amount: number }[];
  // Real selections behind this specific quotation — used so the PDF's
  // Technical Specification Sheet reflects what was actually configured
  // (manhole/discharge-valve bore) instead of a fixed
  // 10 KL reference value.
  manholeId?: string;
}

export interface WizardState {
  product?: ProductCode;
  designType?: DesignType;
  variation?: Variation;
  capacity?: CapacityOption;
  customer?: Company;
  motor?: MotorPrice;
  gearbox?: GearboxPrice;
  preview?: QuotationPreview;
  // Free-form snapshot of everything QuotationPage needs to rebuild its
  // in-progress form (BOM rows, assembly selections, PI/PO numbers, etc.).
  // Written on every relevant change and read back on mount so that
  // navigating away (e.g. to Preview PDF) and back with the browser's
  // back button — or a full page refresh — doesn't lose unsaved edits.
  // Keyed loosely as Record<string, unknown> here since WizardContext
  // doesn't need to know QuotationPage's internal shape.
  draft?: Record<string, unknown>;
}

interface WizardContextValue {
  state: WizardState;
  set: (patch: Partial<WizardState>) => void;
  reset: () => void;
}

const WizardContext = createContext<WizardContextValue | null>(null);

// sessionStorage (not localStorage) — cleared when the tab closes, matches
// "resume where I left off within this session" rather than persisting a
// stale in-progress quotation forever across browser restarts.
export const WIZARD_STORAGE_KEY = 'rajyog-wizard-state-v1';
const STORAGE_KEY = WIZARD_STORAGE_KEY;

function loadInitialState(): WizardState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as WizardState) : {};
  } catch {
    return {};
  }
}

export function WizardProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WizardState>(loadInitialState);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage full or unavailable (private browsing) — the in-memory
      // state still works for the current tab session, it just won't
      // survive a refresh. Not worth surfacing to the user.
    }
  }, [state]);

  const value = useMemo<WizardContextValue>(
    () => ({
      state,
      set: (patch) => setState((s) => ({ ...s, ...patch })),
      reset: () => {
        setState({});
        try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
      },
    }),
    [state],
  );

  return <WizardContext.Provider value={value}>{children}</WizardContext.Provider>;
}

export function useWizard(): WizardContextValue {
  const ctx = useContext(WizardContext);
  if (!ctx) throw new Error('useWizard must be used within WizardProvider');
  return ctx;
}
