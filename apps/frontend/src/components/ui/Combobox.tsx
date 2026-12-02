import React, { useState, useRef, useEffect, useId } from 'react';
import { useUiText } from '@/lib/ui-text';

interface ComboboxProps {
  label?: string;
  options: { label: string; value: string }[];
  value: string;
  onChange: (val: string) => void;
  onInputChange?: (query: string) => void;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function Combobox({
  label,
  options,
  value,
  onChange,
  onInputChange,
  error,
  placeholder,
  disabled = false,
}: ComboboxProps) {
  const localize = useUiText();
  const id = useId();
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const filteredOptions =
    query === ''
      ? options
      : options.filter((opt) =>
          opt.label.toLowerCase().includes(query.toLowerCase()),
        );

  const selectedOption = options.find((o) => o.value === value);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      )
        setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div className="relative w-full" ref={containerRef}>
      {label && (
        <label
          htmlFor={id}
          className="mb-1.5 block text-sm font-medium text-[var(--app-fg)]"
        >
          {localize(label)}
        </label>
      )}

      {/* Input */}
      <input
        id={id}
        type="text"
        className={`app-input w-full pr-8 ${error ? 'border-red-400 ring-red-200 dark:border-red-600 dark:ring-red-900/40' : ''}`}
        placeholder={localize(placeholder)}
        value={isOpen ? query : (localize(selectedOption?.label) || '')}
        onChange={(e) => {
          const val = e.target.value;
          setQuery(val);
          const exactOption = options.find(
            (opt) => opt.value === val || opt.label === val,
          );
          if (exactOption) onChange(exactOption.value);
          if (onInputChange) onInputChange(val);
          setIsOpen(true);
        }}
        onFocus={() => !disabled && setIsOpen(true)}
        disabled={disabled}
        autoComplete="off"
      />

      {/* Chevron */}
      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3" style={{ top: label ? '1.75rem' : 0 }}>
        <svg className="h-4 w-4 text-[var(--app-muted)]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 15L12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9" />
        </svg>
      </div>

      {/* Dropdown */}
      {isOpen && !disabled && filteredOptions.length > 0 && (
        <ul className="animate-fade-in absolute z-50 mt-1.5 max-h-60 w-full overflow-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] py-1 shadow-xl shadow-black/10 focus:outline-none dark:shadow-black/40">
          {filteredOptions.map((opt) => (
            <li
              key={opt.value}
              className="relative flex cursor-pointer select-none items-center px-3 py-2 text-sm text-[var(--app-fg)] hover:bg-[var(--app-accent)]/10 hover:text-[var(--app-accent)]"
              onClick={() => {
                onChange(opt.value);
                setQuery('');
                setIsOpen(false);
              }}
            >
              {/* Selected checkmark */}
              {opt.value === value && (
                <svg className="mr-2 h-4 w-4 shrink-0 text-[var(--app-accent)]" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                </svg>
              )}
              <span className={`block truncate ${opt.value === value ? '' : 'ml-6'}`}>
                {localize(opt.label)}
              </span>
            </li>
          ))}
        </ul>
      )}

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
}
