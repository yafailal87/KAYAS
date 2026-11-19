'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export type DockPreviewKind = 'planning' | 'invoices' | 'volumes' | 'notifications';

export interface DockPreviewData {
  summary: string;
  empty: string;
  items: { id: string; title: string; detail?: string; value?: string; unread?: boolean }[];
}

const labels = {
  fr: {
    loading: 'Chargement…',
    unavailable: 'Aperçu indisponible.',
    open: 'Ouvrir le module',
  },
  ar: {
    loading: 'جارٍ التحميل…',
    unavailable: 'المعاينة غير متاحة.',
    open: 'فتح الوحدة',
  },
  ary: {
    loading: 'جاري التحميل…',
    unavailable: 'المعاينة ما متوفراش.',
    open: 'حلّ القسم',
  },
};

export function DockPreview({
  kind,
  href,
  label,
  locale,
  onOpenModule,
}: {
  kind: DockPreviewKind;
  href: string;
  label: string;
  locale: string;
  onOpenModule: () => void;
}) {
  const t = locale === 'ar' || locale === 'ary' ? labels[locale] : labels.fr;
  const [state, setState] = useState<{ query: string; data: DockPreviewData | null }>();
  const query = new URLSearchParams({ kind, locale }).toString();
  const current = state?.query === query ? state.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/workspace-preview?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => (response.ok ? ((await response.json()) as DockPreviewData) : null))
      .then((data) => {
        if (!controller.signal.aborted) setState({ query, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ query, data: null });
      });
    return () => controller.abort();
  }, [query]);

  return (
    <div className="dock-preview" data-testid={`dock-preview-${kind}`} aria-busy={current === undefined}>
      {current === undefined ? (
        <p className="py-3 text-sm text-muted" role="status">
          {t.loading}
        </p>
      ) : current === null ? (
        <p className="py-3 text-sm text-muted" role="status">
          {t.unavailable}
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm font-medium text-ink" data-testid="dock-preview-summary" dir="auto">
            {current.summary}
          </p>
          {current.items.length ? (
            <ul className="my-3 divide-y divide-rule border-y border-rule" data-testid="dock-preview-items">
              {current.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0 wrap-anywhere">
                    <p className={item.unread ? 'font-semibold text-ink' : 'text-ink'} dir="auto">
                      {item.title}
                    </p>
                    {item.detail && (
                      <p className="text-xs text-muted" dir="auto">
                        {item.detail}
                      </p>
                    )}
                  </div>
                  {item.value && (
                    <bdi dir="auto" className="shrink-0 whitespace-nowrap text-xs font-medium text-forest">
                      {item.value}
                    </bdi>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-3 text-sm text-muted">{current.empty}</p>
          )}
        </>
      )}
      <Link
        href={href}
        prefetch={false}
        onNavigate={onOpenModule}
        className="btn btn-secondary btn-sm mt-2"
        aria-label={`${t.open} · ${label}`}
        data-testid="dock-preview-full-link"
      >
        {t.open}
      </Link>
    </div>
  );
}
