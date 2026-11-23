'use client';

import { type KeyboardEvent, type ReactNode, useId, useState } from 'react';
import './client-record.css';

type Tab = { id: string; label: string; content: ReactNode };

export function ClientRecordTabs({
  label,
  tabs,
  links,
  summary,
  initialTab,
}: {
  label: string;
  tabs: Tab[];
  links: ReactNode;
  summary: ReactNode;
  initialTab: string;
}) {
  const id = useId();
  const [selection, setSelection] = useState({ routeTab: initialTab, activeTab: initialTab });
  const activeTab = selection.routeTab === initialTab ? selection.activeTab : initialTab;
  const selected = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === activeTab),
  );

  function selectTab(tab: Tab) {
    setSelection({ routeTab: initialTab, activeTab: tab.id });
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const forward = event.key === (event.currentTarget.matches(':dir(rtl)') ? 'ArrowLeft' : 'ArrowRight');
        next = (selected + (forward ? 1 : -1) + tabs.length) % tabs.length;
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    const tab = tabs[next];
    if (tab) selectTab(tab);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  return (
    <>
      {summary}
      <div className="client-record-toolbar">
        <div className="client-record-tablist" role="tablist" aria-label={label} onKeyDown={moveFocus}>
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              type="button"
              id={`${id}-tab-${tab.id}`}
              role="tab"
              aria-selected={selected === index}
              aria-controls={`${id}-panel-${tab.id}`}
              tabIndex={selected === index ? 0 : -1}
              onClick={() => selectTab(tab)}
              data-testid={`client-tab-${tab.id}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {links && <div className="client-record-links">{links}</div>}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          id={`${id}-panel-${tab.id}`}
          className="client-record-tabpanel"
          role="tabpanel"
          aria-labelledby={`${id}-tab-${tab.id}`}
          hidden={selected !== index}
          tabIndex={0}
        >
          {tab.content}
        </div>
      ))}
    </>
  );
}
