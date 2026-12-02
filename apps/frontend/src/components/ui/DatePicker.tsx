import React, { forwardRef, useId } from 'react';
import type { InputHTMLAttributes } from 'react';
import { useUiText } from '@/lib/ui-text';

interface DatePickerProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(
  ({ label, error, className = '', ...props }, ref) => {
    const localize = useUiText();
    const generatedId = useId();
    const id = props.id ?? generatedId;
    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={id}
            className="mb-1.5 block text-sm font-medium text-[var(--app-fg)]"
          >
            {localize(label)}
          </label>
        )}
        <input
          id={id}
          type="date"
          ref={ref}
          className={`app-input w-full ${
            error
              ? 'border-red-400 ring-red-200 dark:border-red-600 dark:ring-red-900/40'
              : ''
          } ${className}`}
          {...props}
          placeholder={localize(props.placeholder)}
        />
        {error && (
          <p className="mt-1.5 flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
            <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
            </svg>
            {localize(error)}
          </p>
        )}
      </div>
    );
  },
);
DatePicker.displayName = 'DatePicker';
