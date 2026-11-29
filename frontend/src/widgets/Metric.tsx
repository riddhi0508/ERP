import type { ReactNode } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: string | number;
  icon?: ReactNode;
  trend?: { value: string; up: boolean; note?: string };
  accent?: 'navy' | 'steel' | 'teal' | 'success' | 'warning';
  className?: string;
  /** Makes the whole card a button (e.g. filter a table). */
  onClick?: () => void;
  /** Highlights the card while its filter is switched on. */
  active?: boolean;
}

const accentClasses = {
  navy: 'bg-navy-50 text-navy-700',
  steel: 'bg-steel-50 text-steel-600',
  teal: 'bg-teal-50 text-teal-600',
  success: 'bg-success-50 text-success-600',
  warning: 'bg-warning-50 text-warning-600',
};

export function MetricCard({
  label,
  value,
  icon,
  trend,
  accent = 'navy',
  className = '',
  onClick,
  active = false,
}: MetricCardProps) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': active } : {})}
      className={`card-base p-5 animate-fade-in text-left w-full ${onClick ? 'cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-teal-500/40' : ''} ${active ? 'ring-2 ring-navy-600 bg-navy-50/40' : ''} ${className}`}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink-500 uppercase tracking-wide">{label}</p>
          <p className="text-2xl font-semibold text-ink-900 mt-2 tabular-nums">{value}</p>
        </div>
        {icon && (
          <div className={`grid place-items-center h-10 w-10 rounded-xl shrink-0 ${accentClasses[accent]}`}>
            {icon}
          </div>
        )}
      </div>
      {trend && (
        <div className="flex items-center gap-1.5 mt-3">
          <span
            className={[
              'inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-lg',
              trend.up ? 'text-success-700 bg-success-50' : 'text-danger-700 bg-danger-50',
            ].join(' ')}
          >
            {trend.up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {trend.value}
          </span>
          {trend.note !== '' && <span className="text-xs text-ink-400">{trend.note ?? 'vs last week'}</span>}
        </div>
      )}
    </Wrapper>
  );
}

interface InfoTileProps {
  label: string;
  value: string | number;
  className?: string;
}

export function InfoTile({ label, value, className = '' }: InfoTileProps) {
  return (
    <div className={`rounded-2xl bg-ink-50 border border-ink-200/60 px-4 py-3 ${className}`}>
      <p className="text-2xs font-medium text-ink-500 uppercase tracking-wide">{label}</p>
      <p className="text-sm font-semibold text-ink-900 mt-1 truncate">{value}</p>
    </div>
  );
}

interface SummaryRowProps {
  label: string;
  value: string;
  emphasis?: boolean;
}

export function SummaryRow({ label, value, emphasis = false }: SummaryRowProps) {
  return (
    <div className={`flex items-center justify-between py-2.5 ${emphasis ? 'border-t border-ink-200 pt-3 mt-1' : ''}`}>
      <span className={`text-sm ${emphasis ? 'font-semibold text-ink-900' : 'text-ink-600'}`}>{label}</span>
      <span className={`tabular-nums ${emphasis ? 'text-lg font-bold text-navy-800' : 'text-sm font-semibold text-ink-800'}`}>
        {value}
      </span>
    </div>
  );
}
