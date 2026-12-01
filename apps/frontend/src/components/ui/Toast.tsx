import React, { useEffect } from 'react';
import { useUiText } from '@/lib/ui-text';

interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info' | 'warning';
  onClose: () => void;
  duration?: number;
}

const config = {
  success: {
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" />
      </svg>
    ),
    color: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/90 dark:border-emerald-800/70',
    bar: 'bg-emerald-500',
  },
  error: {
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" />
      </svg>
    ),
    color: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-50 border-rose-200 dark:bg-rose-950/90 dark:border-rose-800/70',
    bar: 'bg-rose-500',
  },
  warning: {
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
      </svg>
    ),
    color: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-50 border-amber-200 dark:bg-amber-950/90 dark:border-amber-800/70',
    bar: 'bg-amber-500',
  },
  info: {
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z" clipRule="evenodd" />
      </svg>
    ),
    color: 'text-sky-700 dark:text-sky-300',
    bg: 'bg-sky-50 border-sky-200 dark:bg-sky-950/90 dark:border-sky-800/70',
    bar: 'bg-sky-500',
  },
} as const;

export function Toast({ message, type = 'info', onClose, duration = 4000 }: ToastProps) {
  const localize = useUiText();
  const { icon, color, bg, bar } = config[type];

  useEffect(() => {
    const t = setTimeout(onClose, duration);
    return () => clearTimeout(t);
  }, [duration, onClose]);

  return (
    <div className="fixed bottom-5 right-5 z-[100] animate-fade-in">
      <div
        className={`relative flex w-[340px] max-w-[90vw] items-start gap-3 overflow-hidden rounded-xl border p-4 shadow-lg backdrop-blur-md ${bg}`}
      >
        <div className={`absolute inset-y-0 left-0 w-1 rounded-l-xl ${bar}`} />

        <div className={`mt-0.5 flex-shrink-0 ${color}`}>{icon}</div>

        <p className={`flex-1 text-sm font-medium leading-relaxed ${color}`}>
          {localize(message)}
        </p>

        <button
          type="button"
          onClick={onClose}
          aria-label={localize('Close notification')}
          className={`rounded-md p-1 transition ${color} opacity-60 hover:opacity-100`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
