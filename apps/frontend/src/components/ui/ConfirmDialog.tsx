import { LocalizedText } from '@/components/ui/LocalizedText';
import React from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { useUiText } from '@/lib/ui-text';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  impactMessage?: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  isLoading?: boolean;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  impactMessage,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDestructive = false,
  isLoading = false,
  children,
}: ConfirmDialogProps) {
  const localize = useUiText();
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div className="mt-1 space-y-4">
        <p className="text-sm leading-relaxed text-[var(--app-muted)]">
          {localize(message)}
        </p>

        {children && (
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-canvas)] p-4 text-sm">
            {children}
          </div>
        )}

        {impactMessage && (
          <div className="flex gap-3 rounded-xl border border-amber-200/80 bg-amber-50/80 p-4 dark:border-amber-800/40 dark:bg-amber-950/20">
            {/* Warning icon */}
            <div className="mt-0.5 shrink-0">
              <svg className="h-4 w-4 text-amber-600 dark:text-amber-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd"/>
              </svg>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <LocalizedText text="Impact Warning" />
              </p>
              <p className="mt-1 text-sm text-amber-700/80 dark:text-amber-300/70">
                {localize(impactMessage)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-6 flex flex-row-reverse gap-3">
        <Button
          variant={isDestructive ? 'danger' : 'primary'}
          onClick={onConfirm}
          isLoading={isLoading}
        >
          {localize(confirmText)}
        </Button>
        <Button
          variant="secondary"
          onClick={onClose}
          disabled={isLoading}
        >
          {localize(cancelText)}
        </Button>
      </div>
    </Modal>
  );
}
