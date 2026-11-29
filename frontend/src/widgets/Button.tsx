import { forwardRef, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-navy-700 text-white hover:bg-navy-800 active:bg-navy-900 shadow-sm',
  secondary:
    'bg-steel-600 text-white hover:bg-steel-700 active:bg-steel-800 shadow-sm',
  outline:
    'bg-white text-navy-700 border border-ink-300 hover:bg-ink-50 hover:border-steel-400',
  ghost: 'bg-transparent text-ink-700 hover:bg-ink-100',
  danger: 'bg-danger-600 text-white hover:bg-danger-700 active:bg-danger-700',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5 rounded-xl',
  md: 'h-11 px-5 text-sm gap-2 rounded-2xl',
  lg: 'h-12 px-6 text-base gap-2.5 rounded-2xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    leftIcon,
    rightIcon,
    loading = false,
    fullWidth = false,
    className = '',
    children,
    disabled,
    onClick,
    ...rest
  },
  ref,
) {
  const ripples = useRef<Array<{ id: number; x: number; y: number }>>([]);
  const [, force] = useState(0);

  function handleRipple(e: React.MouseEvent<HTMLButtonElement>) {
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const id = Date.now();
    ripples.current.push({ id, x: e.clientX - rect.left, y: e.clientY - rect.top });
    force((n) => n + 1);
    setTimeout(() => {
      ripples.current = ripples.current.filter((r) => r.id !== id);
      force((n) => n + 1);
    }, 600);
  }

  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      onClick={(e) => {
        handleRipple(e);
        onClick?.(e);
      }}
      className={[
        'relative inline-flex items-center justify-center font-medium transition-all duration-200',
        'select-none overflow-hidden whitespace-nowrap',
        'focus-visible:ring-2 focus-visible:ring-teal-500/40 focus-visible:ring-offset-2',
        'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]',
        variantClasses[variant],
        sizeClasses[size],
        fullWidth ? 'w-full' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center bg-inherit">
          <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
        </span>
      )}
      {leftIcon && !loading && <span className="shrink-0">{leftIcon}</span>}
      <span className={loading ? 'opacity-0' : ''}>{children}</span>
      {rightIcon && !loading && <span className="shrink-0">{rightIcon}</span>}
      {ripples.current.map((r) => (
        <span
          key={r.id}
          className="ripple-ink"
          style={{ left: r.x, top: r.y, width: 12, height: 12 }}
        />
      ))}
    </button>
  );
});
