import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { Brand } from '@/ui';
import { SimBand } from './sim-band';
import './public-frame.css';

/** Shared KAYAS frame for sign-in, authenticator enrolment, and public messages. */
export async function PublicFrame({
  locale,
  title,
  children,
  width = 'max-w-sm',
}: {
  locale: string;
  title: ReactNode;
  children: ReactNode;
  width?: string;
}) {
  const t = await getTranslations('shell');
  return (
    <div className="public-frame">
      <header className="on-forest public-brand">
        <Brand tone="white" width={200} />
      </header>
      <SimBand locale={locale} />
      <main className="public-main">
        <div className={`public-panel w-full ${width}`}>
          <h1>{title}</h1>
          <div className="mt-6">{children}</div>
        </div>
      </main>
      {/* The descriptor is its own line, never part of the logo. */}
      <footer className="px-4 py-6 text-center text-sm text-muted" data-testid="brand-descriptor">
        {t('descriptor')}
      </footer>
    </div>
  );
}
