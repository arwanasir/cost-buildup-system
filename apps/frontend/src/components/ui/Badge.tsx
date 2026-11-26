import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?:
    | 'default'
    | 'secondary'
    | 'primary'
    | 'success'
    | 'warning'
    | 'danger'
    | 'info';
  className?: string;
}

export function Badge({
  children,
  variant = 'default',
  className = '',
}: BadgeProps) {
  const variants = {
    default: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
    secondary: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
    primary: 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200',
    success: 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200',
    warning: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
    danger: 'bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200',
    info: 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
