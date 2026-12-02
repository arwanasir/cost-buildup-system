import type { AxiosError } from 'axios';
import { useUiText } from '@/lib/ui-text';

interface FormErrorProps {
  error: unknown;
}

function getMessage(error: unknown): string | null {
  if (!error) return null;

  const responseMessage = (error as AxiosError<{ message?: string | string[] }>)
    .response?.data?.message;
  if (Array.isArray(responseMessage)) return responseMessage.join(', ');
  if (responseMessage) return responseMessage;
  if (error instanceof Error) return error.message;
  return 'Unable to save changes. Please review the form and try again.';
}

export function FormError({ error }: FormErrorProps) {
  const localize = useUiText();
  const message = getMessage(error);
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-red-200/70 bg-red-50/70 px-4 py-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400"
    >
      {/* Error icon */}
      <svg className="mt-0.5 h-4 w-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
      </svg>
      <span>{localize(message)}</span>
    </div>
  );
}
