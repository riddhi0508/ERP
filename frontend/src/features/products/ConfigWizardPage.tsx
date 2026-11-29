import { useMemo } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Package, Layers, SlidersHorizontal, Gauge, FileText } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { Stepper, type Step } from '@/widgets/Stepper';
import { InfoTile } from '@/widgets/Metric';
import { useWizard } from '@/features/quotation/WizardContext';
import { PRODUCTS, DESIGN_TYPES, VARIATIONS, CAPACITIES } from '@/constants';
import { productIcon, productAccent } from '../products/productMeta';
import type { DesignType, Variation } from '@/models';

export function ConfigWizardPage() {
  const { productCode } = useParams();
  const navigate = useNavigate();
  const wizard = useWizard();

  const product = useMemo(
    () => PRODUCTS.find((p) => p.code === productCode),
    [productCode],
  );

  const hasDesign = !!product?.hasDesignType;
  const steps: Step[] = useMemo(() => {
    const base: Step[] = [
      { id: 'product', label: 'Product', shortLabel: 'Product' },
    ];
    if (hasDesign) base.push({ id: 'design', label: 'Design', shortLabel: 'Design' });
    base.push({ id: 'variation', label: 'Variation', shortLabel: 'Variation' });
    base.push({ id: 'capacity', label: 'Capacity', shortLabel: 'Capacity' });
    base.push({ id: 'quotation', label: 'Quotation', shortLabel: 'Quote' });
    return base;
  }, [hasDesign]);

  if (!product) return <Navigate to="/portfolio" replace />;

  const stepIndex = (() => {
    if (!wizard.state.designType && hasDesign) return 1;
    if (hasDesign && wizard.state.designType && !wizard.state.variation) return 2;
    if (!hasDesign && !wizard.state.variation) return 1;
    if (!wizard.state.capacity) return hasDesign ? 3 : 2;
    return hasDesign ? 4 : 3;
  })();

  const currentStep = steps[stepIndex];

  function next() {
    if (currentStep.id === 'quotation') {
      navigate('/quotation/new');
      return;
    }
  }

  const capacities = CAPACITIES[product.code];

  return (
    <div className="space-y-6 animate-fade-in">
      <Card className="p-4 sm:p-5">
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={() => navigate('/portfolio')}
            className="grid place-items-center h-9 w-9 rounded-xl text-ink-600 hover:bg-ink-100 transition-colors"
            aria-label="Back to portfolio"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink-900 truncate">{product.fullName}</h2>
            <p className="text-xs text-ink-500">Configure your {product.name} quotation</p>
          </div>
        </div>
        <Stepper steps={steps} current={stepIndex} />
      </Card>

      <Card className="p-5 sm:p-7">
        <StepContent
          productCode={product.code}
          stepId={currentStep.id}
          hasDesign={hasDesign}
          onSelect={(patch) => wizard.set(patch)}
          onProceed={(patch) => wizard.set(patch)}
          designType={wizard.state.designType}
          variation={wizard.state.variation}
          capacity={wizard.state.capacity}
          capacities={capacities}
          onFinish={next}
        />
      </Card>

      <SelectionSummary
        product={product.fullName}
        designType={wizard.state.designType}
        variation={wizard.state.variation}
        capacity={wizard.state.capacity?.label}
      />
    </div>
  );
}

interface StepContentProps {
  productCode: string;
  stepId: string;
  hasDesign: boolean;
  designType?: DesignType;
  variation?: Variation;
  capacity?: { label: string };
  capacities: { id: string; label: string; valueLiters: number }[];
  onSelect: (patch: Record<string, unknown>) => void;
  onProceed: (patch: Record<string, unknown>) => void;
  onFinish: () => void;
}

function StepContent(props: StepContentProps) {
  if (props.stepId === 'product') {
    const Icon = productIcon[props.productCode as keyof typeof productIcon];
    const accent = productAccent[props.productCode as keyof typeof productAccent];
    return (
      <div>
        <SectionTitle
          title="Confirm Product"
          subtitle="You selected the following equipment"
          icon={<Package className="h-5 w-5" />}
        />
        <div className={`mt-5 rounded-2xl bg-gradient-to-br ${accent} p-6 flex items-center gap-5`}>
          <div className="grid place-items-center h-16 w-16 rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur">
            <Icon className="h-8 w-8 text-white" />
          </div>
          <div>
            <p className="text-white/70 text-xs font-semibold uppercase tracking-wider">{props.productCode}</p>
            <p className="text-white text-xl font-bold">{props.productCode}</p>
          </div>
        </div>
        <div className="flex justify-end mt-6">
          <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={() => props.onProceed({})}>
            Continue
          </Button>
        </div>
      </div>
    );
  }

  if (props.stepId === 'design') {
    return (
      <ChoiceStep
        title="Select Design Type"
        subtitle="Choose the construction type for this equipment"
        icon={<Layers className="h-5 w-5" />}
        options={DESIGN_TYPES.map((d) => ({ id: d, label: d, description: designDescription(d) }))}
        selected={props.designType}
        onSelect={(v) => props.onSelect({ designType: v as DesignType })}
      />
    );
  }

  if (props.stepId === 'variation') {
    return (
      <ChoiceStep
        title="Select Variation"
        subtitle="GMP for pharmaceutical grade, Non GMP for general process"
        icon={<SlidersHorizontal className="h-5 w-5" />}
        options={VARIATIONS.map((v) => ({ id: v, label: v, description: variationDescription(v) }))}
        selected={props.variation}
        onSelect={(v) => props.onSelect({ variation: v as Variation })}
      />
    );
  }

  if (props.stepId === 'capacity') {
    return (
      <div>
        <SectionTitle
          title="Select Capacity"
          subtitle="Choose the working volume for this equipment"
          icon={<Gauge className="h-5 w-5" />}
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-5">
          {props.capacities.map((c) => {
            const active = props.capacity?.label === c.label;
            return (
              <button
                key={c.id}
                onClick={() => props.onSelect({ capacity: c })}
                className={[
                  'p-4 rounded-2xl border text-center transition-all',
                  active
                    ? 'border-navy-700 bg-navy-50 ring-2 ring-navy-700/10'
                    : 'border-ink-200 bg-white hover:border-steel-300 hover:bg-ink-50',
                ].join(' ')}
              >
                <p className={`text-lg font-bold ${active ? 'text-navy-800' : 'text-ink-800'}`}>{c.label}</p>
                <p className="text-2xs text-ink-500 mt-1">{c.valueLiters} L working volume</p>
              </button>
            );
          })}
        </div>
        {props.capacity && (
          <div className="flex justify-end mt-6">
            <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={() => props.onProceed({})}>
              Review Quotation
            </Button>
          </div>
        )}
      </div>
    );
  }

  // quotation review step
  return (
    <div>
      <SectionTitle
        title="Review & Generate"
        subtitle="Confirm your selection before generating the quotation"
        icon={<FileText className="h-5 w-5" />}
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
        <InfoTile label="Product" value={props.productCode} />
        {props.hasDesign && <InfoTile label="Design Type" value={props.designType ?? '—'} />}
        <InfoTile label="Variation" value={props.variation ?? '—'} />
        <InfoTile label="Capacity" value={props.capacity?.label ?? '—'} />
      </div>
      <div className="flex justify-end mt-6">
        <Button rightIcon={<ArrowRight className="h-4 w-4" />} onClick={props.onFinish}>
          Generate Quotation
        </Button>
      </div>
    </div>
  );
}

interface ChoiceStepProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  options: { id: string; label: string; description: string }[];
  selected?: string;
  onSelect: (id: string) => void;
}

function ChoiceStep({ title, subtitle, icon, options, selected, onSelect }: ChoiceStepProps) {
  return (
    <div>
      <SectionTitle title={title} subtitle={subtitle} icon={icon} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-5">
        {options.map((o) => {
          const active = selected === o.id;
          return (
            <button
              key={o.id}
              onClick={() => onSelect(o.id)}
              className={[
                'flex items-center gap-4 p-5 rounded-2xl border text-left transition-all',
                active
                  ? 'border-navy-700 bg-navy-50 ring-2 ring-navy-700/10'
                  : 'border-ink-200 bg-white hover:border-steel-300 hover:shadow-card',
              ].join(' ')}
            >
              <div
                className={[
                  'grid place-items-center h-11 w-11 rounded-xl shrink-0 transition-colors',
                  active ? 'bg-navy-700 text-white' : 'bg-ink-100 text-ink-500',
                ].join(' ')}
              >
                {active ? <Check className="h-5 w-5" /> : <span className="text-sm font-bold">{o.label.charAt(0)}</span>}
              </div>
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${active ? 'text-navy-800' : 'text-ink-900'}`}>{o.label}</p>
                <p className="text-xs text-ink-500 mt-0.5">{o.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SelectionSummary({
  product,
  designType,
  variation,
  capacity,
}: {
  product: string;
  designType?: string;
  variation?: string;
  capacity?: string;
}) {
  return (
    <Card className="p-5">
      <h4 className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-3">Current Selection</h4>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <SummaryChip label={product} active />
        {designType && <SummaryChip label={designType} active />}
        {variation && <SummaryChip label={variation} active />}
        {capacity && <SummaryChip label={capacity} active />}
      </div>
    </Card>
  );
}

function SummaryChip({ label, active }: { label: string; active?: boolean }) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold',
        active ? 'bg-navy-50 text-navy-700 border border-navy-100' : 'bg-ink-100 text-ink-600',
      ].join(' ')}
    >
      <Check className="h-3 w-3 text-teal-500" />
      {label}
    </span>
  );
}

function designDescription(d: DesignType): string {
  return d === 'Detachable'
    ? 'Filter bowl detaches from the drive — easier cleaning & maintenance.'
    : 'Single-piece construction — compact footprint, fewer leak paths.';
}

function variationDescription(v: Variation): string {
  return v === 'GMP'
    ? 'cGMP-compliant finish for pharmaceutical & sterile applications.'
    : 'General industrial finish for non-sterile process applications.';
}
