import { useUiText } from '@/lib/ui-text';
import React from 'react';

interface Step {
  id: string;
  label: string;
  status?: string;
}

interface StepperProps {
  steps: Step[];
  currentStepIndex?: number;
}

export function Stepper({ steps, currentStepIndex = 0 }: StepperProps) {
  const localize = useUiText();
  return (
    <nav aria-label={localize('Progress')}>
      <ol className="flex items-start gap-0">
        {steps.map((step, index) => {
          const hasExplicitStatus = Boolean(step.status);
          const isCompleted = hasExplicitStatus
            ? step.status === 'complete'
            : index < currentStepIndex;
          const isCurrent = hasExplicitStatus
            ? step.status === 'current'
            : index === currentStepIndex;
          const isLast = index === steps.length - 1;

          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className={`relative flex flex-1 flex-col items-center ${!isLast ? 'pr-0' : ''}`}
            >
              {/* Connector line */}
              {!isLast && (
                <div
                  className="absolute left-1/2 top-4 h-0.5 w-full"
                  style={{ left: 'calc(50% + 1.25rem)' }}
                  aria-hidden="true"
                >
                  <div
                    className={`h-full transition-all duration-500 ${
                      isCompleted
                        ? 'bg-[var(--app-accent)]'
                        : 'bg-[var(--app-border)]'
                    }`}
                    style={{ width: 'calc(100% - 2.5rem)' }}
                  />
                </div>
              )}

              {/* Circle */}
              <div
                className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ring-2 ring-offset-2 ring-offset-[var(--app-canvas)] transition-all duration-200 ${
                  isCompleted
                    ? 'bg-[var(--app-accent)] text-white ring-[var(--app-accent)]'
                    : isCurrent
                      ? 'bg-[var(--app-accent)]/10 text-[var(--app-accent)] ring-[var(--app-accent)]'
                      : 'bg-[var(--app-surface)] text-[var(--app-muted)] ring-[var(--app-border)]'
                }`}
              >
                {isCompleted ? (
                  /* Checkmark */
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                ) : (
                  <span>{index + 1}</span>
                )}
              </div>

              {/* Label */}
              <div
                className={`mt-2 max-w-[80px] text-center text-[11px] font-medium uppercase tracking-wide transition-colors ${
                  isCurrent
                    ? 'text-[var(--app-accent)]'
                    : isCompleted
                      ? 'text-[var(--app-fg)]'
                      : 'text-[var(--app-muted)]'
                }`}
              >
                {localize(step.label)}
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
