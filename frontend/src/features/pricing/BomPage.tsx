import { useEffect, useRef, useState } from 'react';
import {
  Database, UploadCloud, FileSpreadsheet, CheckCircle2, Check, Pencil,
} from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { useToast } from '@/widgets/Toast';
import { bomUploadRepository, type BomUploadResult } from '@/repositories';
import { PRODUCTS, DESIGN_TYPES, VARIATIONS, CAPACITIES } from '@/constants';
import type { ProductCode, DesignType, Variation, CapacityOption } from '@/models';

// Uploads a BOM Excel sheet for a specific Equipment / Design Type / Variation
// / Capacity combination via upload_anfd_capacity.php. The selection flow
// mirrors ConfigWizardPage.tsx (used for quotations): pick the equipment
// first: if it has a design type (ANF, ANFD), ask Design Type next, then
// Variation, then Capacity; every other equipment skips straight from
// Equipment to Variation, then Capacity.

type StepId = 'product' | 'design' | 'variation' | 'capacity' | 'upload';

export function BomPage() {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const [product, setProduct] = useState<ProductCode | null>(null);
  const [designType, setDesignType] = useState<DesignType | null>(null);
  const [variation, setVariation] = useState<Variation | null>(null);
  const [capacity, setCapacity] = useState<CapacityOption | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<BomUploadResult | null>(null);
  // Capacity ids that already have a BOM uploaded for the chosen configuration (shown green, locked).
  const [uploadedCapacities, setUploadedCapacities] = useState<string[]>([]);

  const productMeta = product ? PRODUCTS.find((p) => p.code === product) ?? null : null;
  const hasDesign = !!productMeta?.hasDesignType;

  const step: StepId = (() => {
    if (!product) return 'product';
    if (hasDesign && !designType) return 'design';
    if (!variation) return 'variation';
    if (!capacity) return 'capacity';
    return 'upload';
  })();

  // Look up which capacities are already uploaded once product / design / variation are chosen.
  useEffect(() => {
    if (!productMeta || !variation || (hasDesign && !designType)) {
      setUploadedCapacities([]);
      return;
    }
    let active = true;
    bomUploadRepository
      .uploadedCapacities({
        product: productMeta.code,
        designType: hasDesign ? designType ?? undefined : undefined,
        variation,
        capacities: CAPACITIES[productMeta.code].map((c) => c.id),
      })
      .then((ids) => { if (active) setUploadedCapacities(Array.isArray(ids) ? ids : []); })
      .catch(() => { if (active) setUploadedCapacities([]); }); // endpoint missing/unreachable: leave every capacity clickable
    return () => { active = false; };
  }, [productMeta, hasDesign, designType, variation]);

  function resetFrom(from: StepId) {
    // Clears everything at and after `from` so changing an earlier choice
    // doesn't leave a stale later selection in place.
    if (from === 'product') { setProduct(null); setDesignType(null); setVariation(null); setCapacity(null); }
    if (from === 'design') { setDesignType(null); setVariation(null); setCapacity(null); }
    if (from === 'variation') { setVariation(null); setCapacity(null); }
    if (from === 'capacity') { setCapacity(null); }
    setFile(null);
    setResult(null);
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    setResult(null);
  }

  async function upload() {
    if (!file || !productMeta || !variation || !capacity) return;
    setUploading(true);
    try {
      const res = await bomUploadRepository.upload(file, {
        product: productMeta.code,
        designType: hasDesign ? designType ?? undefined : undefined,
        variation,
        capacity: capacity.id,
      });
      setResult(res);
      setUploadedCapacities((prev) => (prev.includes(capacity.id) ? prev : [...prev, capacity.id]));
      toast.notify(`Saved to '${res.table}': ${res.inserted} components, ${res.bought_inserted ?? 0} bought-out items, ${res.skipped} skipped.`, 'success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Upload failed';
      toast.notify(msg, 'error');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-5 animate-fade-in max-w-2xl mx-auto">
      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Upload Bill of Materials"
          subtitle="Import an Excel sheet of BOM items for a specific equipment configuration"
          icon={<Database className="h-5 w-5" />}
        />

        {/* Selection summary — only shows choices already made, each editable. */}
        {(product || variation || capacity) && (
          <div className="flex flex-wrap items-center gap-2 mt-5">
            {productMeta && (
              <SummaryChip label={productMeta.name} onEdit={() => resetFrom('product')} />
            )}
            {hasDesign && designType && (
              <SummaryChip label={designType} onEdit={() => resetFrom('design')} />
            )}
            {variation && (
              <SummaryChip label={variation} onEdit={() => resetFrom('variation')} />
            )}
            {capacity && (
              <SummaryChip label={capacity.label} onEdit={() => resetFrom('capacity')} />
            )}
          </div>
        )}

        {step === 'product' && (
          <div className="mt-5">
            <p className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-3">Select Equipment</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {PRODUCTS.map((p) => (
                <button
                  key={p.code}
                  onClick={() => setProduct(p.code)}
                  className="p-4 rounded-2xl border border-ink-200 bg-white text-left hover:border-steel-300 hover:bg-ink-50 transition-colors"
                >
                  <p className="text-sm font-bold text-ink-800">{p.name}</p>
                  <p className="text-2xs text-ink-500 mt-1">{p.fullName}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 'design' && (
          <div className="mt-5">
            <p className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-3">Select Design Type</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DESIGN_TYPES.map((d) => (
                <button
                  key={d}
                  onClick={() => setDesignType(d)}
                  className="p-4 rounded-2xl border border-ink-200 bg-white text-left hover:border-steel-300 hover:bg-ink-50 transition-colors"
                >
                  <p className="text-sm font-bold text-ink-800">{d}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 'variation' && (
          <div className="mt-5">
            <p className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-3">Select Variation</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {VARIATIONS.map((v) => (
                <button
                  key={v}
                  onClick={() => setVariation(v)}
                  className="p-4 rounded-2xl border border-ink-200 bg-white text-left hover:border-steel-300 hover:bg-ink-50 transition-colors"
                >
                  <p className="text-sm font-bold text-ink-800">{v}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 'capacity' && productMeta && (
          <div className="mt-5">
            <p className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-3">Select Capacity</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {CAPACITIES[productMeta.code].map((c) => {
                const uploaded = uploadedCapacities.includes(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => setCapacity(c)}
                    disabled={uploaded}
                    title={uploaded ? 'BOM already uploaded' : undefined}
                    className={uploaded
                      ? 'p-4 rounded-2xl border border-success-500/40 bg-success-50 text-center cursor-not-allowed'
                      : 'p-4 rounded-2xl border border-ink-200 bg-white text-center hover:border-steel-300 hover:bg-ink-50 transition-colors'}
                  >
                    <p className={`text-sm font-bold ${uploaded ? 'text-success-700' : 'text-ink-800'}`}>{c.label}</p>
                    {uploaded && (
                      <p className="mt-1 inline-flex items-center gap-1 text-2xs font-medium text-success-700">
                        <Check className="h-3 w-3" /> Uploaded
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 'upload' && productMeta && variation && capacity && (
          <div className="mt-5">
            <p className="text-2xs text-ink-500 mb-3">
              Components are imported only when their Description already exists in the reference table for
              {' '}{productMeta.name}{hasDesign && designType ? ` · ${designType}` : ''} · {variation}. Rows that carry a price in the
              BOUGHT PRICE / TOTAL PRICE column are saved as bought-out items (gear box, motors, stool, mechanical seal and I-bolts
              are left out — they are priced separately). Uploading again replaces what was saved for {capacity.label}.
            </p>

            <div
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  setFile(f);
                  setResult(null);
                }
              }}
              className="border-2 border-dashed border-ink-300 rounded-2xl p-10 text-center cursor-pointer hover:border-steel-400 hover:bg-ink-50 transition-colors"
            >
              <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={onPick} />
              <div className="grid place-items-center h-14 w-14 rounded-2xl bg-navy-50 text-navy-700 mx-auto">
                {result ? <CheckCircle2 className="h-7 w-7 text-success-600" /> : <UploadCloud className="h-7 w-7" />}
              </div>
              <p className="mt-4 text-sm font-semibold text-ink-800">
                {file ? file.name : 'Drag & drop or click to browse'}
              </p>
              <p className="text-xs text-ink-500 mt-1">.xlsx only · {capacity.label}</p>
            </div>

            {file && (
              <div className="flex items-center justify-between mt-5 p-3 rounded-xl bg-ink-50">
                <div className="flex items-center gap-3 min-w-0">
                  <FileSpreadsheet className="h-5 w-5 text-steel-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink-800 truncate">{file.name}</p>
                    <p className="text-2xs text-ink-500">{(file.size / 1024).toFixed(0)} KB</p>
                  </div>
                </div>
                <Button size="sm" loading={uploading} onClick={upload}>
                  Upload
                </Button>
              </div>
            )}

            {result && (
              <div className="mt-4 p-3.5 rounded-xl bg-success-50 border border-success-100 text-sm text-success-700">
                Saved to <span className="font-semibold">{result.table}</span> — {result.inserted} components,
                {' '}{result.bought_inserted ?? 0} bought-out items, {result.skipped} skipped.
                {result.mode === 'bought_only' && ' (Reference sheet: only its bought-out items were written.)'}
                {result.bought_samples && result.bought_samples.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-xs space-y-0.5">
                    {result.bought_samples.map((line) => <li key={line} className="break-words">{line}</li>)}
                  </ul>
                )}
              </div>
            )}
            {result?.warnings && result.warnings.length > 0 && (
              <div className="mt-3 p-3.5 rounded-xl bg-warning-50 border border-warning-100 text-xs text-warning-700 space-y-1">
                {result.warnings.map((w) => <p key={w}>{w}</p>)}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function SummaryChip({ label, onEdit }: { label: string; onEdit: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl text-xs font-semibold bg-navy-50 text-navy-700 border border-navy-100">
      <Check className="h-3 w-3 text-teal-500" />
      {label}
      <button
        onClick={onEdit}
        className="grid place-items-center h-5 w-5 rounded-lg hover:bg-navy-100 transition-colors"
        aria-label={`Change ${label}`}
      >
        <Pencil className="h-3 w-3" />
      </button>
    </span>
  );
}