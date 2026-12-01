import React, { useEffect, useRef } from 'react';
import { useUiText } from '@/lib/ui-text';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '5xl' | string;
  footer?: React.ReactNode;
}

const sizeMap: Record<string, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '5xl': 'max-w-5xl',
};

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  size = 'md',
  footer,
}: ModalProps) {
  const localize = useUiText();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sizeClass = sizeMap[size] ?? 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={panelRef}
        className={`app-modal-panel relative z-10 w-full ${sizeClass} animate-scale-in overflow-hidden rounded-2xl border shadow-2xl`}
        style={{
          background: 'var(--app-surface)',
          borderColor: 'var(--app-line)',
          color: 'var(--app-ink)',
        }}
      >
        <div
          className="app-modal-heading flex items-center justify-between gap-4 border-b px-6 py-4"
          style={{
            borderColor: 'var(--app-line)',
            background: 'var(--app-surface2)',
          }}
        >
          <h3
            className="text-base font-bold tracking-tight"
            style={{ color: 'var(--app-ink)' }}
          >
            {localize(title)}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={localize('Close')}
            className="cursor-pointer rounded-lg p-1.5 transition hover:bg-slate-500/15"
            style={{ color: 'var(--app-muted)' }}
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="max-h-[calc(100dvh-14rem)] overflow-y-auto px-6 py-5">
          {children}
        </div>

        {footer && (
          <div
            className="flex items-center justify-end gap-3 border-t px-6 py-4"
            style={{
              borderColor: 'var(--app-line)',
              background: 'var(--app-surface2)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
