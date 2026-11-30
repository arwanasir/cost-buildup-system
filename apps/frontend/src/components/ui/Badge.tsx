import React from 'react';

type BadgeVariant = 'default' | 'secondary' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const styles: Record<BadgeVariant, { pill: string; dot: string }> = {
  default:   { pill: 'bg-slate-100 text-slate-600 ring-slate-200',   dot: 'bg-slate-400' },
  secondary: { pill: 'bg-slate-100 text-slate-600 ring-slate-200',   dot: 'bg-slate-400' },
  primary:   { pill: 'bg-teal-50  text-teal-700  ring-teal-200',    dot: 'bg-teal-500' },
  success:   { pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  warning:   { pill: 'bg-amber-50  text-amber-700  ring-amber-200',  dot: 'bg-amber-500' },
  danger:    { pill: 'bg-rose-50   text-rose-700   ring-rose-200',   dot: 'bg-rose-500' },
  info:      { pill: 'bg-sky-50    text-sky-700    ring-sky-200',    dot: 'bg-sky-500' },
};

export function Badge({ children, variant = 'default', dot = false, className = '' }: BadgeProps) {
  const { pill, dot: dotColor } = styles[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${pill} ${className}`}
    >
      {dot && (
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${dotColor} flex-shrink-0`} />
      )}
      {children}
    </span>
  );
}
