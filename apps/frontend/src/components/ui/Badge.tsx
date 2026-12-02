import React from 'react';

type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const styles: Record<BadgeVariant, { bg: string; text: string; ring: string; dot: string }> = {
  default: {
    bg: 'color-mix(in srgb, var(--app-muted) 12%, transparent)',
    text: 'var(--app-ink2)',
    ring: 'color-mix(in srgb, var(--app-muted) 25%, transparent)',
    dot: 'bg-slate-400',
  },
  secondary: {
    bg: 'color-mix(in srgb, var(--app-muted) 12%, transparent)',
    text: 'var(--app-ink2)',
    ring: 'color-mix(in srgb, var(--app-muted) 25%, transparent)',
    dot: 'bg-slate-400',
  },
  primary: {
    bg: 'color-mix(in srgb, #14b8a6 13%, transparent)',
    text: 'var(--app-accent)',
    ring: 'color-mix(in srgb, #14b8a6 28%, transparent)',
    dot: 'bg-teal-500',
  },
  success: {
    bg: 'color-mix(in srgb, #10b981 13%, transparent)',
    text: '#059669',
    ring: 'color-mix(in srgb, #10b981 28%, transparent)',
    dot: 'bg-emerald-500',
  },
  warning: {
    bg: 'color-mix(in srgb, #f59e0b 14%, transparent)',
    text: '#b45309',
    ring: 'color-mix(in srgb, #f59e0b 30%, transparent)',
    dot: 'bg-amber-500',
  },
  danger: {
    bg: 'color-mix(in srgb, #f43f5e 13%, transparent)',
    text: '#e11d48',
    ring: 'color-mix(in srgb, #f43f5e 28%, transparent)',
    dot: 'bg-rose-500',
  },
  info: {
    bg: 'color-mix(in srgb, #0ea5e9 13%, transparent)',
    text: '#0284c7',
    ring: 'color-mix(in srgb, #0ea5e9 28%, transparent)',
    dot: 'bg-sky-500',
  },
};

export function Badge({
  children,
  variant = 'default',
  dot = false,
  className = '',
}: BadgeProps) {
  const s = styles[variant];
  const darkTextHelper =
    variant === 'success'
      ? 'text-emerald-700'
      : variant === 'warning'
        ? 'text-amber-700'
        : variant === 'danger'
          ? 'text-rose-700'
          : variant === 'info'
            ? 'text-sky-700'
            : '';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${darkTextHelper} ${className}`}
      style={{
        backgroundColor: s.bg,
        color: darkTextHelper ? undefined : s.text,
        boxShadow: `inset 0 0 0 1px ${s.ring}`,
      }}
    >
      {dot && (
        <span
          className={`inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full ${s.dot}`}
        />
      )}
      {children}
    </span>
  );
}
