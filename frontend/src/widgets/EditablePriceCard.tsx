import { useEffect, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { formatCurrency, relativeTime } from '@/utils/format';

interface EditablePriceCardProps {
  title: string;
  subtitle?: string;
  price: number;
  unit?: string;
  updatedAt?: string;
  badge?: string;
  onSave: (value: number) => Promise<void>;
}

export function EditablePriceCard({
  title,
  subtitle,
  price,
  unit,
  updatedAt,
  badge,
  onSave,
}: EditablePriceCardProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(price));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!editing) setValue(String(price));
  }, [price, editing]);

  async function save() {
    const num = Number(value);
    if (Number.isNaN(num) || num < 0) return;
    if (num === price) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(num);
      setEditing(false);
      setDirty(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card-base p-4 sm:p-5 group transition-all hover:shadow-card-hover">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-ink-900 truncate">{title}</h4>
            {badge && (
              <span className="text-2xs font-semibold px-1.5 py-0.5 rounded-md bg-ink-100 text-ink-600 shrink-0">
                {badge}
              </span>
            )}
          </div>
          {subtitle && <p className="text-xs text-ink-500 mt-0.5 truncate">{subtitle}</p>}
        </div>
        <span
          className={[
            'shrink-0 h-2 w-2 rounded-full',
            dirty ? 'bg-success-500' : 'bg-ink-300',
          ].join(' ')}
          title={dirty ? 'Updated' : 'Unchanged'}
        />
      </div>

      <div className="mt-4">
        {editing ? (
          <div className="flex items-center gap-2">
            <div className="flex items-center h-10 flex-1 rounded-xl bg-white border border-steel-400 focus-within:ring-2 focus-within:ring-teal-500/20">
              <span className="pl-3 text-ink-400 text-sm">₹</span>
              <input
                autoFocus
                type="number"
                min={0}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') save();
                  if (e.key === 'Escape') setEditing(false);
                }}
                className="w-full h-full px-2 bg-transparent text-sm font-semibold text-ink-900 outline-none"
              />
              {unit && <span className="pr-3 text-xs text-ink-400">/{unit}</span>}
            </div>
            <button
              onClick={save}
              disabled={saving}
              className="grid place-items-center h-10 w-10 rounded-xl bg-success-600 text-white hover:bg-success-700 transition-colors disabled:opacity-50"
              aria-label="Save"
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              onClick={() => setEditing(false)}
              disabled={saving}
              className="grid place-items-center h-10 w-10 rounded-xl bg-ink-100 text-ink-600 hover:bg-ink-200 transition-colors"
              aria-label="Cancel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xl font-bold text-navy-800 tabular-nums">
                {formatCurrency(price)}
              </p>
              {unit && <p className="text-2xs text-ink-400 mt-0.5">per {unit}</p>}
            </div>
            <button
              onClick={() => setEditing(true)}
              className="grid place-items-center h-9 w-9 rounded-xl text-ink-400 hover:text-navy-700 hover:bg-ink-100 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
              aria-label="Edit price"
            >
              <Pencil className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {updatedAt && (
        <p className="text-2xs text-ink-400 mt-3">Updated {relativeTime(updatedAt)}</p>
      )}
    </div>
  );
}
