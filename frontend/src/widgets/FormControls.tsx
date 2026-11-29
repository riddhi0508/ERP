import { forwardRef, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

const base =
  'w-full rounded-2xl bg-white border border-ink-200 text-sm text-ink-800 placeholder:text-ink-400 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20';

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> { label?: string; error?: string }

/** Multi-line text, styled like TextField. */
export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextAreaField({ label, error, className = '', ...rest }, ref) {
  return (
    <label className="block">
      {label && <span className="block text-xs font-medium text-ink-600 mb-1.5">{label}</span>}
      <textarea ref={ref} className={`${base} px-3.5 py-2.5 ${error ? 'border-danger-500' : ''} ${className}`} {...rest} />
      {error && <span className="block text-xs text-danger-600 mt-1">{error}</span>}
    </label>
  );
});

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
}

/** Drop-down, styled like TextField. */
export const SelectField = forwardRef<HTMLSelectElement, SelectProps>(function SelectField({ label, value, onChange, options, placeholder, className = '', ...rest }, ref) {
  return (
    <label className="block">
      {label && <span className="block text-xs font-medium text-ink-600 mb-1.5">{label}</span>}
      <select ref={ref} value={value} onChange={(e) => onChange(e.target.value)} className={`${base} h-11 px-3 ${className}`} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
});

/** Small coloured label (status, priority ...). */
export function Pill({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted'; children: ReactNode }) {
  const cls = {
    ok: 'bg-success-50 text-success-700',
    warn: 'bg-warning-50 text-warning-700',
    bad: 'bg-danger-50 text-danger-700',
    info: 'bg-steel-50 text-steel-700',
    muted: 'bg-ink-100 text-ink-600',
  }[tone];
  return <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}
