import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useEffect } from 'react';
import { useUiText } from '@/lib/ui-text';

interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info';
  onClose: () => void;
  duration?: number;
}

export function Toast({
  message,
  type = 'info',
  onClose,
  duration = 3000,
}: ToastProps) {
  const localize = useUiText();
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  const colors = {
    success: 'bg-green-50 text-green-800 border-green-400',
    error: 'bg-red-50 text-red-800 border-red-400',
    info: 'bg-blue-50 text-blue-800 border-blue-400',
  };

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <div
        className={`border-l-4 p-4 shadow-lg rounded-md bg-white ${colors[type]}`}
      >
        <div className="flex justify-between items-center gap-4">
          <p className="text-sm font-medium">{localize(message)}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label={localize('Close notification')}
            className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-900 focus:outline-none"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
