import { useUiText } from '@/lib/ui-text';
import { useNavigate } from 'react-router-dom';

export function BackButton({
  to,
  label = 'Back to list',
}: {
  to: string;
  label?: string;
}) {
  const navigate = useNavigate();
  const localize = useUiText();

  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className="mb-5 inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-sm font-medium text-[var(--app-muted)] shadow-xs transition-all hover:border-[var(--app-accent)]/40 hover:text-[var(--app-accent)] hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2"
    >
      <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
      </svg>
      <span>{localize(label)}</span>
    </button>
  );
}
