import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(
  function SearchField({ value, onChange, placeholder = 'Search…', className = '' }, ref) {
    return (
      <div className={`relative ${className}`}>
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" />
        <input
          ref={ref}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full h-11 pl-10 pr-9 rounded-2xl bg-white border border-ink-200 text-sm text-ink-800 placeholder:text-ink-400 transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20"
        />
        {value && (
          <button
            onClick={() => onChange('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-ink-400 hover:text-ink-700 hover:bg-ink-100 transition-colors"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  },
);

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?: string;
  prefix?: ReactNode;
  suffix?: ReactNode;
  error?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField({ label, prefix, suffix, error, className = '', id, ...rest }, ref) {
    return (
      <label className="block" htmlFor={id}>
        {label && (
          <span className="block text-xs font-medium text-ink-600 mb-1.5">{label}</span>
        )}
        <div
          className={[
            'flex items-center h-11 rounded-2xl bg-white border transition-all',
            'focus-within:ring-2 focus-within:ring-teal-500/20',
            error ? 'border-danger-500' : 'border-ink-200 focus-within:border-steel-400',
            className,
          ].join(' ')}
        >
          {prefix && <span className="pl-3.5 text-ink-400 text-sm">{prefix}</span>}
          <input
            ref={ref}
            id={id}
            className="w-full h-full px-3.5 bg-transparent text-sm text-ink-800 placeholder:text-ink-400 outline-none"
            {...rest}
          />
          {suffix && <span className="pr-3.5 text-ink-500 text-sm font-medium">{suffix}</span>}
        </div>
        {error && <span className="block text-xs text-danger-600 mt-1">{error}</span>}
      </label>
    );
  },
);
