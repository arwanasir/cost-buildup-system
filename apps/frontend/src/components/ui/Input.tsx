import React, { forwardRef, useId } from 'react';
import type { InputHTMLAttributes } from 'react';
import { useUiText } from '@/lib/ui-text';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, className = '', leftAddon, rightAddon, ...props }, ref) => {
    const localize = useUiText();
    const generatedId = useId();
    const id = props.id ?? generatedId;

    const inputCls = `
      app-input
      ${error ? '!border-rose-500 focus:!ring-rose-500/20 focus:!border-rose-500' : ''}
      ${leftAddon ? '!pl-10' : ''}
      ${rightAddon ? '!pr-10' : ''}
      ${className}
    `.replace(/\s+/g, ' ').trim();

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={id}
            className="mb-1.5 block text-[13px] font-semibold text-[var(--app-ink2)]"
          >
            {localize(label)}
          </label>
        )}
        <div className="relative">
          {leftAddon && (
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--app-muted)]">
              {leftAddon}
            </div>
          )}
          <input
            id={id}
            ref={ref}
            className={inputCls}
            {...props}
            placeholder={props.placeholder ? localize(props.placeholder) : props.placeholder}
          />
          {rightAddon && (
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-[var(--app-muted)]">
              {rightAddon}
            </div>
          )}
        </div>
        {hint && !error && (
          <p className="mt-1.5 text-xs text-[var(--app-muted)]">{localize(hint)}</p>
        )}
        {error && (
          <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600">
            <svg className="h-3.5 w-3.5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
            </svg>
            {localize(error)}
          </p>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';
