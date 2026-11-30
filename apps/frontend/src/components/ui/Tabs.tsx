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
      {/* Tab strip */}
      <div
        className="flex overflow-x-auto border-b scrollbar-none"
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
              className={`relative flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-3 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 ${
                isActive
                  ? 'border-b-2 border-teal-600 text-teal-700'
                  : 'border-b-2 border-transparent hover:text-slate-700'
              }`}
              style={{ marginBottom: '-1px', color: isActive ? 'var(--app-accent)' : 'var(--app-muted)' }}
            >
              {localize(tab.label)}
              {tab.badge !== undefined && (
                <span
                  className={`inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                    isActive ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Panel */}
      <div className="pt-5" role="tabpanel" id={`panel-${selected}`}>
        {tabs.find((t) => t.id === selected)?.content}
      </div>
    </div>
  );
}
