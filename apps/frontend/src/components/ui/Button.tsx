import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?:
    | 'primary'
    | 'secondary'
    | 'danger'
    | 'ghost'
    | 'success'
    | 'warning'
    | 'outline';
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const Spinner = () => (
  <svg
    className="h-4 w-4 animate-spin text-current"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

export function Button({
  isLoading,
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  leftIcon,
  rightIcon,
  ...props
}: ButtonProps) {
  const base =
    'app-button inline-flex items-center justify-center gap-2 font-semibold rounded-[10px] border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer active:translate-y-px';

  const sizes = {
    sm: 'h-8 px-3 text-xs tracking-wide',
    md: 'h-10 px-4 text-sm tracking-[.005em]',
    lg: 'h-11 px-5 text-sm tracking-[.005em]',
  };

  const variants: Record<string, string> = {
    primary:
      'border-transparent bg-[#0f766e] text-white hover:bg-[#115e59] active:bg-[#134e4a] focus-visible:ring-teal-600 shadow-sm shadow-teal-950/15',
    secondary:
      'app-button-secondary border-[var(--app-line2)] bg-[var(--app-surface)] text-[var(--app-ink)] hover:bg-[var(--app-surface2)] focus-visible:ring-teal-600 shadow-xs',
    outline:
      'border-[var(--app-accent)] bg-transparent text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] focus-visible:ring-teal-600',
    danger:
      'border-transparent bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800 focus-visible:ring-rose-500 shadow-sm shadow-rose-950/15',
    success:
      'border-transparent bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800 focus-visible:ring-emerald-500 shadow-sm shadow-emerald-950/15',
    warning:
      'border-transparent bg-amber-600 text-white hover:bg-amber-700 active:bg-amber-800 focus-visible:ring-amber-500 shadow-sm',
    ghost:
      'border-transparent bg-transparent text-[var(--app-ink2)] hover:bg-slate-500/10 focus-visible:ring-slate-400',
  };

  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      disabled={isLoading || props.disabled}
      {...props}
    >
      {isLoading ? <Spinner /> : leftIcon}
      {children}
      {!isLoading && rightIcon}
    </button>
  );
}
