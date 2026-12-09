import React, { forwardRef, useId } from 'react';
import type { InputHTMLAttributes } from 'react';

interface FxInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  currency?: string;
}

export const FxInput = forwardRef<HTMLInputElement, FxInputProps>(
  ({ label, error, currency = 'USD', className = '', ...props }, ref) => {
    const generatedId = useId();
    const id = props.id ?? generatedId;
    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={id}
            className="mb-1.5 block text-sm font-medium text-[var(--app-fg)]"
          >
            {label}
          </label>
        )}
        <div className="relative">
          <input
            id={id}
            type="number"
            step="0.000001"
            ref={ref}
            className={`app-input w-full pr-16 tabular-nums ${
              error
                ? 'border-red-400 ring-red-200 dark:border-red-600 dark:ring-red-900/40'
                : ''
            } ${className}`}
            {...props}
            {...('value' in props ? { value: props.value ?? '' } : {})}
          />
          {/* Currency badge */}
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
            <span className="rounded-md bg-[var(--app-canvas)] px-1.5 py-0.5 text-xs font-semibold text-[var(--app-muted)] ring-1 ring-[var(--app-border)]">
              {currency}
            </span>
          </div>
        </div>
        {error && (
          <p className="mt-1.5 flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
            <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
            </svg>
            {error}
          </p>
        )}
      </div>
    );
  },
);
FxInput.displayName = 'FxInput';
