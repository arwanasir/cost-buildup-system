import React from 'react';

interface SkeletonProps {
  className?: string;
  /** Render multiple stacked rows */
  rows?: number;
}

export function Skeleton({ className = '', rows }: SkeletonProps) {
  if (rows) {
    return (
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className={`animate-pulse rounded-lg ${i === 0 ? 'h-5 w-2/3' : 'h-4 w-full'}`}
            style={{ background: 'color-mix(in srgb, var(--app-muted) 12%, transparent)' }}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      className={`animate-pulse rounded-xl ${className}`}
      style={{ background: 'color-mix(in srgb, var(--app-muted) 12%, transparent)' }}
    />
  );
}

/** Full-page or section skeleton loader */
export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="rounded-2xl border overflow-hidden"
      style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}
    >
      {/* header */}
      <div
        className="flex gap-6 px-5 py-3 border-b"
        style={{ background: 'var(--app-surface2)', borderColor: 'var(--app-line)' }}
      >
        {[40, 25, 20, 15].map((w, i) => (
          <div
            key={i}
            className="animate-pulse h-3 rounded"
            style={{
              width: `${w}%`,
              background: 'color-mix(in srgb, var(--app-muted) 15%, transparent)',
            }}
          />
        ))}
      </div>
      {/* rows */}
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="flex gap-6 px-5 py-4 border-b last:border-0"
          style={{ borderColor: 'var(--app-line)' }}
        >
          {[40, 25, 20, 15].map((w, j) => (
            <div
              key={j}
              className="animate-pulse h-3.5 rounded"
              style={{
                width: `${w}%`,
                background: 'color-mix(in srgb, var(--app-muted) 10%, transparent)',
                animationDelay: `${(i * 4 + j) * 60}ms`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
