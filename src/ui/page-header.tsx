import type { ReactNode } from 'react';

/** The module title and its primary actions. */
export function PageHeader({ title, actions }: { title: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2.5 pt-2">
      <h1 className="min-w-0 text-lg font-semibold leading-tight">{title}</h1>
      {actions && (
        <div className="page-header-actions flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
