import React, { useState } from 'react';
import { useUiText } from '@/lib/ui-text';

interface Tab {
  id: string;
  label: string;
  content?: React.ReactNode;
  badge?: string | number;
}

interface TabsProps {
  tabs: Tab[];
  defaultTab?: string;
  activeTab?: string;
  onChange?: (tabId: string) => void;
}

export function Tabs({ tabs, defaultTab, activeTab, onChange }: TabsProps) {
  const localize = useUiText();
  const [internal, setInternal] = useState(defaultTab || tabs[0]?.id);
  const selected = activeTab ?? internal;

  const select = (id: string) => {
    setInternal(id);
    onChange?.(id);
  };

  return (
    <div>
      <div
        className="flex overflow-x-auto border-b"
        style={{ borderColor: 'var(--app-line)' }}
        role="tablist"
      >
        {tabs.map((tab) => {
          const isActive = selected === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${tab.id}`}
              onClick={() => select(tab.id)}
              className="relative flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500"
              style={{
                marginBottom: '-1px',
                color: isActive ? 'var(--app-accent)' : 'var(--app-muted)',
                borderBottomColor: isActive ? 'var(--app-accent)' : 'transparent',
              }}
            >
              {localize(tab.label)}
              {tab.badge !== undefined && (
                <span
                  className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: isActive
                      ? 'var(--app-accent-soft)'
                      : 'color-mix(in srgb, var(--app-muted) 14%, transparent)',
                    color: isActive ? 'var(--app-accent)' : 'var(--app-muted)',
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="pt-5" role="tabpanel" id={`panel-${selected}`}>
        {tabs.find((t) => t.id === selected)?.content}
      </div>
    </div>
  );
}
