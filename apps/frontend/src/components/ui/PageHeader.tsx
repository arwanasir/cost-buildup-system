import React from 'react';
import { useUiText } from '@/lib/ui-text';

interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  children?: React.ReactNode;
}

export function PageHeader({ title, description, eyebrow, children }: PageHeaderProps) {
  const localize = useUiText();
  return (
    <div
      className="page-header mb-7 flex flex-col gap-4 rounded-2xl border px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
      style={{
        background: 'linear-gradient(135deg, color-mix(in srgb, var(--app-accent) 6%, var(--app-surface)) 0%, var(--app-surface) 70%)',
        borderColor: 'var(--app-line)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <div className="min-w-0">
        <p className="mb-1 text-[10px] font-bold uppercase tracking-[.2em]" style={{ color: 'var(--app-accent)' }}>
          {localize(eyebrow ?? 'Import Operations')}
        </p>
        <h1
          className="text-2xl font-extrabold leading-tight sm:text-[28px]"
          style={{ letterSpacing: '-0.035em', color: 'var(--app-ink)' }}
        >
          {localize(title)}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed" style={{ color: 'var(--app-muted)' }}>
            {localize(description)}
          </p>
        )}
      </div>
      {children && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
      )}
    </div>
  );
}
