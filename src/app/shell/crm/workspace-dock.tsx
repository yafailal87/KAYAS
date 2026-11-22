'use client';

import {
  createContext,
  lazy,
  Suspense,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { NavGroup } from '../nav-model';
import type { DockPreviewKind } from './dock-preview';
import { FloatingWindow } from './floating-window';
import { Icon } from './icons';

const DockPreview = lazy(() =>
  import('./dock-preview').then(({ DockPreview }) => ({ default: DockPreview })),
);
const AssistantPanel = lazy(() =>
  import('@/modules/assistant/ui/assistant-panel').then(({ AssistantPanel }) => ({
    default: AssistantPanel,
  })),
);

interface Preview {
  kind: DockPreviewKind;
  href: string;
  label: string;
}

type DockSelection = Preview | { kind: 'assistant' };

export interface DockAssistant {
  role: string;
  readOnly: boolean;
  label: string;
  title: string;
}

const OpenPreview = createContext<((preview: Preview) => void) | null>(null);

export function DockNotificationButton({
  href,
  label,
  title,
  count,
}: {
  href: string;
  label: string;
  title: string;
  count: number;
}) {
  const openPreview = useContext(OpenPreview);
  return (
    <button
      type="button"
      className="workspace-dock-link"
      aria-label={title}
      aria-haspopup="dialog"
      title={label}
      data-testid="notification-bell"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        openPreview?.({ kind: 'notifications', href, label });
      }}
    >
      <Icon name="bell" size={19} />
      {count > 0 && (
        <span className="workspace-dock-count" data-testid="notification-count">
          {count}
        </span>
      )}
      <span>{label}</span>
    </button>
  );
}

export function WorkspaceDock({
  groups,
  notifications,
  assistant,
  label,
  closeLabel,
  loadingLabel,
  locale,
}: {
  groups: NavGroup[];
  notifications?: ReactNode;
  assistant?: DockAssistant;
  label: string;
  closeLabel: string;
  loadingLabel: string;
  locale: string;
}) {
  const [selection, setSelection] = useState<DockSelection | null>(null);
  const [assistantOpened, setAssistantOpened] = useState(false);
  const dockRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const dock = dockRef.current;
    const workspace = dock?.parentElement;
    if (!dock || !workspace) return;

    const measureDock = () => {
      workspace.style.setProperty('--dock-block-size', `${dock.getBoundingClientRect().height}px`);
    };
    measureDock();
    const observer = new ResizeObserver(measureDock);
    observer.observe(dock, { box: 'border-box' });
    return () => {
      observer.disconnect();
      workspace.style.removeProperty('--dock-block-size');
    };
  }, []);

  const links = groups.flatMap((group) => group.links);
  const quickLinks = [
    {
      kind: 'planning',
      icon: 'calendar',
      link:
        links.find((link) => link.testId === 'dispatch-link') ??
        links.find((link) => link.testId === 'dispatch-office-link'),
    },
    { kind: 'invoices', icon: 'inbox', link: links.find((link) => link.testId === 'invoice-queue-link') },
    { kind: 'volumes', icon: 'pie', link: links.find((link) => link.testId === 'analytics-link') },
  ] as const;
  const chatOpen = selection?.kind === 'assistant';
  const preview = selection && selection.kind !== 'assistant' ? selection : null;
  const pending = (
    <p className="p-4 text-sm text-muted" role="status">
      {loadingLabel}
    </p>
  );
  const close = useCallback(() => setSelection(null), []);

  return (
    <>
      <aside ref={dockRef} className="workspace-dock" aria-label={label}>
        {quickLinks.map(({ kind, icon, link }) =>
          link ? (
            <button
              key={link.testId}
              type="button"
              className="workspace-dock-link"
              aria-haspopup="dialog"
              aria-label={link.label}
              title={link.label}
              data-testid={`dock-${link.testId}`}
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                setSelection({ kind, href: link.href, label: link.label });
              }}
            >
              <Icon name={icon} size={19} />
              <span>{link.label}</span>
            </button>
          ) : null,
        )}
        <OpenPreview.Provider value={setSelection}>{notifications}</OpenPreview.Provider>
        {assistant && (
          <button
            type="button"
            className="workspace-dock-link"
            aria-label={assistant.label}
            aria-haspopup="dialog"
            aria-expanded={chatOpen}
            aria-controls={chatOpen ? 'assistant-panel' : undefined}
            title={assistant.label}
            data-testid="assistant-open"
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              setAssistantOpened(true);
              setSelection({ kind: 'assistant' });
            }}
          >
            <Icon name="message" size={18} />
            {assistant.label}
          </button>
        )}
      </aside>
      {preview && (
        <FloatingWindow key={preview.kind} title={preview.label} closeLabel={closeLabel} onClose={close}>
          <Suspense fallback={pending}>
            <DockPreview {...preview} locale={locale} onOpenModule={close} />
          </Suspense>
        </FloatingWindow>
      )}
      {assistantOpened && assistant && (
        <FloatingWindow
          title={assistant.title}
          closeLabel={closeLabel}
          closeTestId="assistant-close"
          layout="chat"
          open={chatOpen}
          onClose={close}
        >
          <Suspense fallback={pending}>
            <AssistantPanel role={assistant.role} readOnly={assistant.readOnly} open={chatOpen} />
          </Suspense>
        </FloatingWindow>
      )}
    </>
  );
}
