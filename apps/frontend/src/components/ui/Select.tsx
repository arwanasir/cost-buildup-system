import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { forwardRef, useId } from 'react';
import type { SelectHTMLAttributes } from 'react';
import { useUiText } from '@/lib/ui-text';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: {
    label: string;
    value: string | number;
    translate?: boolean;
    disabled?: boolean;
  }[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, hint, options, className = '', ...props }, ref) => {
    const localize = useUiText();
    const generatedId = useId();
    const id = props.id ?? generatedId;

    const selectCls = `
      block w-full appearance-none rounded-[10px] border bg-white py-2.5 pl-3.5 pr-9 text-sm text-slate-900
      shadow-xs transition-all duration-150
      focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600
      disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-slate-50
      ${error ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500' : 'border-slate-200 hover:border-slate-300'}
      ${className}
    `.replace(/\s+/g, ' ').trim();

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-slate-700">
            {localize(label)}
          </label>
        )}
        <div className="relative">
          <select id={id} ref={ref} className={selectCls} {...props}>
            {!options.some((opt) => opt.value === '') && (
              <option value="" disabled>
                <LocalizedText text="Select an option" />
              </option>
            )}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.translate === false ? opt.label : localize(opt.label)}
              </option>
            ))}
          </select>
          {/* Chevron icon */}
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
            </svg>
          </div>
        </div>
        {hint && !error && (
          <p className="mt-1.5 text-xs text-slate-500">{localize(hint)}</p>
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
Select.displayName = 'Select';
