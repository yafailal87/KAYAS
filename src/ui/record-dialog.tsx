'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef } from 'react';

export function RecordDialog({
  title,
  children,
  closeHref,
  onClose,
  actions,
  className,
}: {
  title: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
} & ({ closeHref: string; onClose?: never } | { closeHref?: never; onClose: () => void })) {
  const router = useRouter();
  const t = useTranslations('recordList');
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const openedHref = closeHref ? window.location.href : null;
    element.showModal();
    return () => {
      element.close();
      requestAnimationFrame(() => {
        if (document.querySelector('.record-dialog[open]')) return;
        const trigger = openedHref
          ? [...document.querySelectorAll<HTMLAnchorElement>('a[aria-haspopup="dialog"]')].find(
              (link) => link.href === openedHref,
            )
          : undefined;
        (trigger ?? previous)?.focus({ preventScroll: true });
      });
    };
  }, [closeHref]);

  function close() {
    if (onClose) onClose();
    else if (closeHref) router.replace(closeHref, { scroll: false });
  }

  return (
    <dialog
      ref={dialog}
      className={className ? `record-dialog ${className}` : 'record-dialog'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
          close();
        }
      }}
    >
      <header className="record-dialog-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="record-dialog-close" aria-label={t('close')} onClick={close}>
          <svg
            aria-hidden="true"
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
          >
            <path d="m6 6 12 12M18 6 6 18" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <div className="record-dialog-body">
        {actions && <div className="record-dialog-actions">{actions}</div>}
        {children}
      </div>
    </dialog>
  );
}
