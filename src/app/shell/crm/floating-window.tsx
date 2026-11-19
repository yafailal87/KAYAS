'use client';

import { useLocale } from 'next-intl';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import './floating-window.css';

type Operation = 'move' | 'resize';
type Frame = Pick<DOMRectReadOnly, 'x' | 'y' | 'width' | 'height'>;

const viewportGap = 12;
const minimumWidth = 300;
const minimumHeight = 180;
const keyboardStep = 16;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

function adjustFrame(frame: Frame, operation: Operation, dx: number, dy: number, rtl: boolean) {
  const viewport = window.visualViewport;
  const left = (viewport?.offsetLeft ?? 0) + viewportGap;
  const top = (viewport?.offsetTop ?? 0) + viewportGap;
  const availableWidth = Math.max(1, (viewport?.width ?? window.innerWidth) - 2 * viewportGap);
  const availableHeight = Math.max(1, (viewport?.height ?? window.innerHeight) - 2 * viewportGap);
  const right = left + availableWidth;
  const bottom = top + availableHeight;
  const width = clamp(frame.width, Math.min(minimumWidth, availableWidth), availableWidth);
  const height = clamp(frame.height, Math.min(minimumHeight, availableHeight), availableHeight);
  const x = clamp(frame.x, left, right - width);
  const y = clamp(frame.y, top, bottom - height);

  if (operation === 'move') {
    return { x: clamp(x + dx, left, right - width), y: clamp(y + dy, top, bottom - height), width, height };
  }

  const maximumWidth = rtl ? x + width - left : right - x;
  const maximumHeight = bottom - y;
  const nextWidth = clamp(width + (rtl ? -dx : dx), Math.min(minimumWidth, maximumWidth), maximumWidth);
  return {
    x: rtl ? x + width - nextWidth : x,
    y,
    width: nextWidth,
    height: clamp(height + dy, Math.min(minimumHeight, maximumHeight), maximumHeight),
  };
}

function positionWindow(element: HTMLDialogElement, frame: Frame) {
  // Set CSSOM properties individually so geometry changes also work under KAYAS's style CSP.
  element.style.setProperty('--floating-x', `${frame.x}px`);
  element.style.setProperty('--floating-y', `${frame.y}px`);
  element.style.setProperty('--floating-width', `${frame.width}px`);
  element.style.setProperty('--floating-height', `${frame.height}px`);
  element.dataset.positioned = 'true';
}

export function FloatingWindow({
  title,
  closeLabel,
  children,
  onClose,
  open = true,
  closeTestId = 'floating-window-close',
  layout = 'preview',
}: {
  title: string;
  closeLabel: string;
  children: ReactNode;
  onClose: () => void;
  open?: boolean;
  closeTestId?: string;
  layout?: 'preview' | 'chat';
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const activeDrag = useRef<{
    operation: Operation;
    pointerId: number;
    x: number;
    y: number;
    frame: Frame;
    rtl: boolean;
  }>(null);
  const titleId = useId();
  const locale = useLocale();
  const arabic = locale === 'ar' || locale === 'ary';
  const moveLabel = arabic ? 'تحريك النافذة' : 'Déplacer la fenêtre';
  const resizeLabel = arabic ? 'تغيير حجم النافذة' : 'Redimensionner la fenêtre';

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const trigger = document.activeElement;
    const viewport = window.visualViewport;

    function keepInViewport() {
      if (element?.dataset.positioned === 'true') {
        positionWindow(element, adjustFrame(element.getBoundingClientRect(), 'move', 0, 0, false));
      }
    }

    element.show();
    keepInViewport();
    element.querySelector<HTMLElement>('[data-floating-focus]')?.focus({ preventScroll: true });
    window.addEventListener('resize', keepInViewport);
    viewport?.addEventListener('resize', keepInViewport);
    return () => {
      window.removeEventListener('resize', keepInViewport);
      viewport?.removeEventListener('resize', keepInViewport);
      activeDrag.current = null;
      const focused = document.activeElement;
      const restore = focused === document.body || element.contains(focused) ? trigger : focused;
      element.close();
      if (restore instanceof HTMLElement && restore.isConnected) restore.focus({ preventScroll: true });
    };
  }, [open]);

  function beginDrag(operation: Operation, event: PointerEvent<HTMLButtonElement>) {
    const element = dialog.current;
    if (!element || event.button !== 0 || activeDrag.current) return;
    activeDrag.current = {
      operation,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      frame: element.getBoundingClientRect(),
      rtl: getComputedStyle(element).direction === 'rtl',
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = activeDrag.current;
    const element = dialog.current;
    if (!element || drag?.pointerId !== event.pointerId) return;
    positionWindow(
      element,
      adjustFrame(drag.frame, drag.operation, event.clientX - drag.x, event.clientY - drag.y, drag.rtl),
    );
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (activeDrag.current?.pointerId === event.pointerId) activeDrag.current = null;
  }

  function handleArrow(operation: Operation, event: KeyboardEvent<HTMLButtonElement>) {
    const element = dialog.current;
    const offsets = {
      ArrowLeft: [-keyboardStep, 0],
      ArrowRight: [keyboardStep, 0],
      ArrowUp: [0, -keyboardStep],
      ArrowDown: [0, keyboardStep],
    } as const;
    const offset = offsets[event.key as keyof typeof offsets];
    if (!element || !offset || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    positionWindow(
      element,
      adjustFrame(
        element.getBoundingClientRect(),
        operation,
        offset[0],
        offset[1],
        getComputedStyle(element).direction === 'rtl',
      ),
    );
  }

  return (
    <dialog
      ref={dialog}
      className="floating-window"
      data-layout={layout}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="floating-window-header">
        <button
          type="button"
          className="floating-window-title"
          aria-label={`${title} — ${moveLabel}`}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
          data-testid="floating-window-drag"
          onPointerDown={(event) => beginDrag('move', event)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={(event) => handleArrow('move', event)}
        >
          <span id={titleId}>{title}</span>
        </button>
        <button
          type="button"
          className="floating-window-close"
          aria-label={closeLabel}
          title={closeLabel}
          data-testid={closeTestId}
          onClick={onClose}
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <div className="floating-window-content">{children}</div>
      <footer className="floating-window-footer">
        <button
          type="button"
          className="floating-window-resize"
          aria-label={resizeLabel}
          title={resizeLabel}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
          data-testid="floating-window-resize"
          onPointerDown={(event) => beginDrag('resize', event)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={(event) => handleArrow('resize', event)}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.35"
          >
            <path d="m2 14 12-12m-7 12 7-7m-2 7 2-2" strokeLinecap="round" />
          </svg>
        </button>
      </footer>
    </dialog>
  );
}
