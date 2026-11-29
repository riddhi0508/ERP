import { Check } from 'lucide-react';

export interface Step {
  id: string;
  label: string;
  shortLabel?: string;
}

interface StepperProps {
  steps: Step[];
  current: number; // 0-indexed
  onStepClick?: (index: number) => void;
  className?: string;
}

export function Stepper({ steps, current, onStepClick, className = '' }: StepperProps) {
  return (
    <nav className={className} aria-label="Progress">
      <ol className="flex items-center gap-1 sm:gap-2">
        {steps.map((step, i) => {
          const isComplete = i < current;
          const isActive = i === current;
          const isClickable = onStepClick && i <= current;
          return (
            <li key={step.id} className="flex items-center gap-1 sm:gap-2 min-w-0">
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onStepClick?.(i)}
                className={[
                  'flex items-center gap-2 rounded-2xl px-2.5 sm:px-3.5 h-10 transition-all',
                  isClickable ? 'cursor-pointer hover:bg-white' : 'cursor-default',
                ].join(' ')}
              >
                <span
                  className={[
                    'grid place-items-center h-7 w-7 rounded-full text-xs font-semibold transition-all shrink-0',
                    isComplete
                      ? 'bg-teal-500 text-white'
                      : isActive
                        ? 'bg-navy-700 text-white ring-4 ring-navy-700/10'
                        : 'bg-ink-200 text-ink-500',
                  ].join(' ')}
                >
                  {isComplete ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span
                  className={[
                    'text-sm font-medium truncate hidden sm:block',
                    isActive ? 'text-navy-800' : isComplete ? 'text-ink-700' : 'text-ink-400',
                  ].join(' ')}
                >
                  {step.label}
                </span>
                <span
                  className={[
                    'text-xs font-semibold sm:hidden',
                    isActive ? 'text-navy-800' : isComplete ? 'text-ink-700' : 'text-ink-400',
                  ].join(' ')}
                >
                  {step.shortLabel ?? i + 1}
                </span>
              </button>
              {i < steps.length - 1 && (
                <span
                  className={[
                    'h-0.5 w-4 sm:w-8 rounded-full transition-colors',
                    isComplete ? 'bg-teal-500' : 'bg-ink-200',
                  ].join(' ')}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
