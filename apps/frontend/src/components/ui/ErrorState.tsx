import { LocalizedText } from '@/components/ui/LocalizedText';
import React from 'react';
import { Button } from './Button';
import { useUiText } from '@/lib/ui-text';

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  const localize = useUiText();
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-red-200/60 bg-red-50/60 px-6 py-10 text-center dark:border-red-900/40 dark:bg-red-950/20">
      {/* Icon */}
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-red-100 ring-1 ring-red-200 dark:bg-red-900/40 dark:ring-red-800/60">
        <svg className="h-7 w-7 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75}
            d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
          />
        </svg>
      </div>

      {/* Title */}
      <h3 className="mb-1.5 text-sm font-semibold text-red-900 dark:text-red-200">
        <LocalizedText text="Something went wrong" />
      </h3>

      {/* Message */}
      <p className="max-w-sm text-sm leading-relaxed text-red-700/80 dark:text-red-300/70">
        {localize(message)}
      </p>

      {/* Retry */}
      {onRetry && (
        <div className="mt-5">
          <Button variant="danger" size="sm" onClick={onRetry}>
            <LocalizedText text="Retry" />
          </Button>
        </div>
      )}
    </div>
  );
}
