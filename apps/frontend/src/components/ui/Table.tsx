import { LocalizedText } from '@/components/ui/LocalizedText';
import React from 'react';

interface Column<T> {
  header: string;
  accessor: keyof T | ((row: T) => React.ReactNode);
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
}

interface TableProps<T> {
  columns?: Column<T>[];
  data?: T[];
  onSort?: (key: keyof T) => void;
  sortKey?: keyof T;
  sortOrder?: 'asc' | 'desc';
  children?: React.ReactNode;
  /** Override max height (default: 600px) */
  maxHeight?: string;
}

const tableWrap = `
  flex min-w-0 flex-col overflow-hidden rounded-2xl border
`.trim();

const tableInner = `overflow-x-auto`;

const SortIcon = ({ active, order }: { active: boolean; order?: 'asc' | 'desc' }) => (
  <span className={`ml-1 inline-flex flex-col gap-[2px] ${active ? 'opacity-100' : 'opacity-30'}`}>
    <svg
      className={`h-2.5 w-2.5 ${active && order === 'asc' ? 'text-teal-600' : 'text-current'}`}
      viewBox="0 0 10 6" fill="currentColor"
    >
      <path d="M5 0L10 6H0L5 0Z" />
    </svg>
    <svg
      className={`h-2.5 w-2.5 ${active && order === 'desc' ? 'text-teal-600' : 'text-current'}`}
      viewBox="0 0 10 6" fill="currentColor"
    >
      <path d="M5 6L0 0H10L5 6Z" />
    </svg>
  </span>
);

export function Table<T>({
  columns,
  data,
  onSort,
  sortKey,
  sortOrder,
  children,
  maxHeight = '600px',
}: TableProps<T>) {
  const borderStyle = { borderColor: 'var(--app-line)' };

  if (children) {
    return (
      <div className={tableWrap} style={borderStyle}>
        <div className={tableInner}>
          <div style={{ maxHeight, overflowY: 'auto' }}>
            <table className="min-w-full border-separate border-spacing-0">{children}</table>
          </div>
        </div>
      </div>
    );
  }

  const safeColumns = columns ?? [];
  const safeData    = data ?? [];

  return (
    <div className={tableWrap} style={borderStyle}>
      <div className={tableInner}>
        <div style={{ maxHeight, overflowY: 'auto' }}>
          <table className="min-w-full border-separate border-spacing-0">
            <thead style={{ background: 'var(--app-surface2)' }} className="sticky top-0 z-10">
              <tr>
                {safeColumns.map((col, i) => {
                  const isActive = sortKey === col.accessor;
                  const align = col.align ?? 'left';
                  return (
                    <th
                      key={i}
                      scope="col"
                      className={`px-5 py-3 text-[10.5px] font-bold uppercase tracking-[.1em] select-none
                        ${col.sortable ? 'cursor-pointer hover:bg-slate-100/60' : ''}
                        ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'}
                      `}
                      style={{
                        color: 'var(--app-muted)',
                        borderBottom: '1px solid var(--app-line)',
                        whiteSpace: 'nowrap',
                      }}
                      onClick={() =>
                        col.sortable &&
                        typeof col.accessor !== 'function' &&
                        onSort?.(col.accessor as keyof T)
                      }
                    >
                      <span className="inline-flex items-center">
                        <LocalizedText text={col.header} />
                        {col.sortable && <SortIcon active={isActive} order={sortOrder} />}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody style={{ background: 'var(--app-surface)' }}>
              {safeData.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(safeColumns.length, 1)}
                    className="px-6 py-14 text-center text-sm"
                    style={{ color: 'var(--app-muted)' }}
                  >
                    <LocalizedText text="No records found." />
                  </td>
                </tr>
              ) : (
                safeData.map((row, i) => (
                  <tr
                    key={i}
                    className="group transition-colors duration-100"
                    style={{
                      borderBottom: i < safeData.length - 1 ? '1px solid var(--app-line)' : 'none',
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.background =
                        'color-mix(in srgb, var(--app-accent) 3.5%, var(--app-surface))';
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.background = 'var(--app-surface)';
                    }}
                  >
                    {safeColumns.map((col, j) => {
                      const align = col.align ?? 'left';
                      return (
                        <td
                          key={j}
                          className={`px-5 py-3.5 text-sm tabular-nums
                            ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'}
                          `}
                          style={{ color: 'var(--app-ink2)' }}
                        >
                          {typeof col.accessor === 'function'
                            ? col.accessor(row)
                            : (row[col.accessor as keyof T] as React.ReactNode)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
