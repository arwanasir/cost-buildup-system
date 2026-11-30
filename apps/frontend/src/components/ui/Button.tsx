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
    className="animate-spin h-4 w-4 text-current"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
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
    'inline-flex items-center justify-center gap-2 font-semibold rounded-[10px] border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none select-none';

  const sizes = {
    sm: 'h-8 px-3 text-xs tracking-wide',
    md: 'h-10 px-4 text-sm tracking-[.01em]',
    lg: 'h-11 px-5 text-sm tracking-[.01em]',
  };

  const variants: Record<string, string> = {
    primary:
      'border-transparent bg-teal-700 text-white hover:bg-teal-800 active:bg-teal-900 focus-visible:ring-teal-600 shadow-sm shadow-teal-900/20',
    secondary:
      'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:bg-slate-100 focus-visible:ring-teal-600 shadow-sm',
    outline:
      'border-teal-600 bg-transparent text-teal-700 hover:bg-teal-50 active:bg-teal-100 focus-visible:ring-teal-600',
    danger:
      'border-transparent bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800 focus-visible:ring-rose-500 shadow-sm shadow-rose-900/20',
    success:
      'border-transparent bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800 focus-visible:ring-emerald-500 shadow-sm shadow-emerald-900/20',
    warning:
      'border-transparent bg-amber-500 text-white hover:bg-amber-600 active:bg-amber-700 focus-visible:ring-amber-500 shadow-sm',
    ghost:
      'border-transparent bg-transparent text-slate-600 hover:bg-slate-100 active:bg-slate-200 focus-visible:ring-slate-400',
  };

  /* dark-mode overrides injected via CSS vars */
  const darkOverrides: Record<string, string> = {
    secondary:
      '[data-theme=dark_&]:border-slate-700 [data-theme=dark_&]:bg-slate-800 [data-theme=dark_&]:text-slate-200 [data-theme=dark_&]:hover:bg-slate-700',
    ghost:
      '[data-theme=dark_&]:text-slate-300 [data-theme=dark_&]:hover:bg-slate-800',
    outline:
      '[data-theme=dark_&]:border-teal-500 [data-theme=dark_&]:text-teal-400 [data-theme=dark_&]:hover:bg-teal-950',
  };

  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${darkOverrides[variant] ?? ''} ${className}`}
      disabled={isLoading || props.disabled}
      {...props}
    >
      {isLoading ? <Spinner /> : leftIcon}
      {children}
      {!isLoading && rightIcon}
    </button>
  );
}
