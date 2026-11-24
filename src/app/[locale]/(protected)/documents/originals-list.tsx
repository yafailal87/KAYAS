import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { originalDocumentHref, type OriginalDocument } from '@/app/shell/crm/original-documents';
import { normalizeName } from '@/modules/master-data';
import { buttonClass, EmptyState, ListSearch, PageHeader, paginate, Pagination, Table, Td, Th } from '@/ui';

function sourceFolder(relativePath: string) {
  const parts = relativePath.split('/');
  if (parts[0] === '2026' && parts.length > 2) return parts.slice(0, 2).join('/');
  return parts.length > 1 ? parts[0]! : '/';
}

const fileFormats: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
};

export async function OriginalsList({
  locale,
  entries,
  query,
}: {
  locale: string;
  entries: OriginalDocument[];
  query: { q?: string; folder?: string; page?: string };
}) {
  const [t, list] = await Promise.all([getTranslations('library.originals'), getTranslations('list')]);
  const path = `/${locale}/documents`;
  const folders = [...new Set(entries.map(({ relativePath }) => sourceFolder(relativePath)))].sort((a, b) =>
    a.localeCompare(b, 'fr'),
  );
  const folder = folders.find((entry) => entry === query.folder);
  const search = typeof query.q === 'string' ? query.q.slice(0, 100) : '';
  const term = normalizeName(search);
  const q = { q: search, folder, page: query.page, view: 'originals' };
  const visible = entries.filter(
    (entry) =>
      (!folder || sourceFolder(entry.relativePath) === folder) &&
      normalizeName(entry.relativePath).includes(term),
  );
  const page = paginate(visible, q);

  function size(bytes: number) {
    const large = bytes >= 1_000_000;
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: large ? 'megabyte' : 'kilobyte',
      maximumFractionDigits: 1,
    }).format(bytes / (large ? 1_000_000 : 1_000));
  }

  return (
    <section className="space-y-3" data-testid="original-document-library">
      <PageHeader
        title={t('title')}
        actions={
          <>
            <ListSearch query={search} resetHref={path} inputTestId="original-document-search">
              <input type="hidden" name="view" value="originals" />
              <select
                className="input module-compact-input"
                name="folder"
                aria-label={t('folder')}
                defaultValue={folder ?? ''}
              >
                <option value="">{t('allFolders')}</option>
                {folders.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry === '/' ? t('root') : entry}
                  </option>
                ))}
              </select>
            </ListSearch>
            <Link className={buttonClass('secondary', true)} href={`${path}?view=generated`} prefetch={false}>
              {t('generated')}
            </Link>
          </>
        }
      />
      <p className="text-sm text-muted" data-testid="original-document-count">
        {t('total', { count: entries.length })}
      </p>
      {page.total === 0 ? (
        <EmptyState title={list('noMatch')} />
      ) : (
        <>
          <Table aria-label={t('title')} data-testid="original-document-table">
            <thead>
              <tr>
                <Th>{t('file')}</Th>
                <Th>{t('folder')}</Th>
                <Th>{t('format')}</Th>
                <Th numeric>{t('size')}</Th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((entry) => {
                const lastSlash = entry.relativePath.lastIndexOf('/');
                return (
                  <tr key={entry.id}>
                    <Td>
                      <a
                        className="font-medium text-[var(--crm-accent)] underline"
                        href={originalDocumentHref(locale, entry.id)}
                      >
                        <bdi>{entry.filename}</bdi>
                      </a>
                    </Td>
                    <Td>
                      <bdi>{lastSlash < 0 ? t('root') : entry.relativePath.slice(0, lastSlash)}</bdi>
                    </Td>
                    <Td>
                      <bdi>{fileFormats[entry.mediaType] ?? '—'}</bdi>
                    </Td>
                    <Td numeric>{size(entry.byteSize)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination
            page={page}
            path={path}
            q={q}
            labels={{
              prev: list('prev'),
              next: list('next'),
              nav: list('pageNav'),
              range: list('range', { from: page.from, to: page.to, total: page.total }),
            }}
          />
        </>
      )}
    </section>
  );
}
