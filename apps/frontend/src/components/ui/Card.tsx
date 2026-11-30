import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  /** Removes padding — use when composing custom layouts inside the card */
  noPadding?: boolean;
}

export function Card({ children, className = '', noPadding = false }: CardProps) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_0_rgba(15,23,42,.07),0_1px_2px_-1px_rgba(15,23,42,.04)] transition-shadow ${!noPadding ? '' : ''} ${className}`}
      style={{ background: 'var(--app-surface)', borderColor: 'var(--app-line)' }}
    >
      {children}
    </div>
  );
}

/** Pre-composed card section with standard padding */
Card.Body = function CardBody({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`p-5 sm:p-6 ${className}`}>{children}</div>;
};

/** Subtle header strip for cards */
Card.Header = function CardHeader({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6 ${className}`}
      style={{ borderColor: 'var(--app-line)' }}
    >
      {children}
    </div>
  );
};

Card.Footer = function CardFooter({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-end gap-3 border-t px-5 py-4 sm:px-6 ${className}`}
      style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface2)' }}
    >
      {children}
    </div>
  );
};
