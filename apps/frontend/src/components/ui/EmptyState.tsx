import React from 'react';
import { useUiText } from '@/lib/ui-text';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  const localize = useUiText();
  return (
    <div
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center"
      style={{ borderColor: 'var(--app-line2)', background: 'var(--app-surface2)' }}
    >
      <div
        className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl"
        style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent)' }}
      >
        {icon ?? (
          <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
          </svg>
        )}
      </div>
      <h3 className="text-base font-semibold" style={{ color: 'var(--app-ink)' }}>
        {localize(title)}
      </h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed" style={{ color: 'var(--app-muted)' }}>
        {localize(description)}
      </p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
