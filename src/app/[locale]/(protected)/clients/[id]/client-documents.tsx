'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Table, Td, Th } from '@/ui';
import { paginate } from '@/ui/list-model';

export type ClientDocument = {
  key: string;
  kind: 'invoice' | 'quote' | 'avoir' | 'bl' | 'purchaseOrder';
  number: string;
  date: string | null;
  sites: string[];
  href?: string;
  scanHref?: string;
};

export function ClientDocumentsPanel({ documents }: { documents: ClientDocument[] }) {
  const t = useTranslations('masterData.clients.documents');
  const library = useTranslations('library');
  const list = useTranslations('list');
  const sites = useTranslations('masterData.sites');
  const [kind, setKind] = useState('');
  const [site, setSite] = useState('');
  const [page, setPage] = useState(1);
  const kinds = [...new Set(documents.map((row) => row.kind))];
  const siteNames = [...new Set(documents.flatMap((row) => row.sites))].sort();
  const kindLabel = (k: ClientDocument['kind']) =>
    k === 'purchaseOrder' ? t('purchaseOrder') : library(`kind.${k}`);
  const filtered = documents.filter(
    (row) => (!kind || row.kind === kind) && (!site || row.sites.includes(site)),
  );
  const visible = paginate(filtered, { page: String(page) }, 12);

  if (documents.length === 0) return <p className="client-record-empty">{library('empty')}</p>;

  return (
    <div className="space-y-3">
      <div className="client-view-filters">
        <label className="block">
          <span className="field-label">{t('kind')}</span>
          <select
            className="input"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{library('all')}</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {kindLabel(k)}
              </option>
            ))}
          </select>
        </label>
        {siteNames.length > 0 && (
          <label className="block">
            <span className="field-label">{sites('label')}</span>
            <select
              className="input"
              value={site}
              onChange={(event) => {
                setSite(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('allSites')}</option>
              {siteNames.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {visible.total === 0 ? (
        <p className="client-record-empty">{list('noMatch')}</p>
      ) : (
        <Table data-testid="client-documents">
          <thead>
            <tr>
              <Th>{t('kind')}</Th>
              <Th>{t('reference')}</Th>
              <Th>{t('date')}</Th>
              <Th>{sites('label')}</Th>
            </tr>
          </thead>
          <tbody>
            {visible.rows.map((row) => (
              <tr key={row.key}>
                <Td>{kindLabel(row.kind)}</Td>
                <Td>
                  {row.href ? (
                    <a className="underline" href={row.href} target="_blank" rel="noopener">
                      <bdi>{row.number}</bdi>
                    </a>
                  ) : (
                    <bdi>{row.number}</bdi>
                  )}
                  {row.scanHref && (
                    <a className="ms-2 underline" href={row.scanHref} target="_blank" rel="noopener">
                      {t('signedScan')}
                    </a>
                  )}
                </Td>
                <Td>
                  <bdi dir="ltr">{row.date ?? '—'}</bdi>
                </Td>
                <Td>
                  <bdi>{row.sites.join(' · ') || '—'}</bdi>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {visible.pages > 1 && (
        <nav className="client-view-pagination" aria-label={list('pageNav')}>
          <span>{list('range', { from: visible.from, to: visible.to, total: visible.total })}</span>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={visible.page === 1}
            onClick={() => setPage(visible.page - 1)}
          >
            {list('prev')}
          </button>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={visible.page === visible.pages}
            onClick={() => setPage(visible.page + 1)}
          >
            {list('next')}
          </button>
        </nav>
      )}
    </div>
  );
}
