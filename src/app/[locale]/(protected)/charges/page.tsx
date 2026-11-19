import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { type ChargeStatus, listCharges } from '@/modules/ledger';
import { ChargeForm } from '@/modules/ledger/ui/charges/charge-form';
import { can, recordMoneyView } from '@/modules/platform-security';
import { requireAnyPagePermission } from '@/modules/platform-security/next';
import {
  buttonClass,
  EmptyState,
  ExportButton,
  FilterBar,
  ModuleSummary,
  Money,
  PageHeader,
  paginate,
  Pagination,
  parseSort,
  RecordDialog,
  recordHref,
  RecordTrigger,
  SortTh,
  sortRows,
  StatusChips,
  StatusPill,
  Table,
  Td,
  Th,
  type PillStatus,
} from '@/ui';
import { recordChargeAction } from './actions';
import { ChargeDetails } from './charge-details';

const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''));
const STATUSES: ChargeStatus[] = [
  'recorded',
  'pending_validation',
  'pending_approval',
  'validated',
  'approved',
  'paid',
  'rejected',
  'reversed',
];
const PILL: Record<ChargeStatus, PillStatus> = {
  recorded: 'ontrack',
  pending_validation: 'due',
  pending_approval: 'due',
  validated: 'ontrack',
  approved: 'ontrack',
  paid: 'paid',
  rejected: 'cancelled',
  reversed: 'cancelled',
};

/** D245, D247: the charges register of the Assistante. The Responsable sees here only what waits for its validation; the owner approves the upper band. */
export default async function ChargesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const { record, ...q } = await searchParams;
  setRequestLocale(locale);
  const user = await requireAnyPagePermission(locale, ['charges.read', 'charges.decide']);
  const pool = getPool('app');
  await recordMoneyView(pool, user, 'screen:charges');
  const today = (await getRequestClock()).today();
  const all = await listCharges(pool, user);
  const t = await getTranslations('ledger.charges');
  const tl = await getTranslations('list');
  const tr = await getTranslations('recordList');
  const path = `/${locale}/charges`;
  const reads = can(user.role, 'charges.read');
  const writes = can(user.role, 'charges.write');
  const selectedId = first(record);
  const selected = all.find((charge) => charge.id === selectedId);
  const closeHref = recordHref(path, q);
  const counts = new Map<ChargeStatus, number>();
  let missingDocuments = 0;
  for (const charge of all) {
    counts.set(charge.status, (counts.get(charge.status) ?? 0) + 1);
    if (charge.noDocument) missingDocuments++;
  }
  const formatCount = new Intl.NumberFormat(locale);
  const awaitingDecision = (counts.get('pending_validation') ?? 0) + (counts.get('pending_approval') ?? 0);
  const state = STATUSES.find((s) => s === first(q.state)) ?? '';
  const noDoc = first(q.nodoc) === '1';
  const text = first(q.q).trim().toLowerCase();
  const filtered = all.filter(
    (c) =>
      (!state || c.status === state) &&
      (!noDoc || c.noDocument) &&
      (!text || c.beneficiary.toLowerCase().includes(text) || c.category.includes(text)),
  );
  const sort = parseSort(q, ['date', 'beneficiary', 'ttc'], { key: 'date', dir: 'desc' });
  const page = paginate(
    sortRows(filtered, sort, {
      date: (c) => c.date,
      beneficiary: (c) => c.beneficiary,
      ttc: (c) => c.ttcCentimes,
    }),
    q,
  );
  return (
    <div>
      <PageHeader
        title={t('title')}
        description={reads ? t('intro') : t('introValidator')}
        actions={
          <>
            {reads && <ExportButton href={`${path}/export`} label={tl('exportCsv')} />}
            {writes && (
              <Link
                href={recordHref(path, q, 'new')}
                scroll={false}
                prefetch={false}
                aria-haspopup="dialog"
                className={buttonClass('primary')}
                data-testid="charge-add"
              >
                {t('save')}
              </Link>
            )}
          </>
        }
      />
      <ModuleSummary
        items={[
          { label: tr('total'), value: formatCount.format(all.length), icon: 'records' },
          { label: tr('awaitingDecision'), value: formatCount.format(awaitingDecision), icon: 'pending' },
          { label: tr('missingDocument'), value: formatCount.format(missingDocuments), icon: 'warning' },
          { label: t('status.paid'), value: formatCount.format(counts.get('paid') ?? 0), icon: 'active' },
        ]}
      />
      {missingDocuments > 0 && (
        <p role="status" className="form-band mb-4 font-semibold" data-testid="charges-no-document">
          {t('noDocumentBanner', { count: missingDocuments })}
        </p>
      )}
      <FilterBar
        label={tl('filters')}
        applyLabel={tl('apply')}
        resetLabel={tl('reset')}
        resetHref={path}
        data-testid="charges-filters"
      >
        <label className="block sm:col-span-2">
          <span className="field-label">{tl('search')}</span>
          <input type="search" name="q" defaultValue={first(q.q)} className="input mt-1" />
        </label>
        {state && <input type="hidden" name="state" value={state} />}
      </FilterBar>
      <StatusChips
        label={tl('status')}
        path={path}
        q={q}
        current={state}
        param="state"
        chips={[
          { value: '', label: tl('statusAll'), count: all.length },
          ...STATUSES.filter((s) => counts.has(s)).map((s) => ({
            value: s,
            label: t(`status.${s}`),
            count: counts.get(s),
          })),
        ]}
      />
      {page.total === 0 ? (
        <EmptyState
          title={all.length === 0 ? t('none') : tl('noMatch')}
          description={all.length === 0 ? undefined : tl('noMatchHint')}
        />
      ) : (
        <Table data-testid="charges-table">
          <thead>
            <tr>
              <SortTh id="beneficiary" sort={sort} path={path} q={q}>
                {t('beneficiary')}
              </SortTh>
              <SortTh id="date" sort={sort} path={path} q={q}>
                {t('date')}
              </SortTh>
              <Th>{t('category')}</Th>
              <SortTh id="ttc" sort={sort} path={path} q={q} numeric>
                {t('ttc')}
              </SortTh>
              <Th>{t('mode')}</Th>
              <Th>{t('statusCol')}</Th>
              <Th>{t('preparedBy')}</Th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((c) => (
              <tr
                key={c.id}
                className="record-row"
                data-testid={`charge-row-${c.beneficiary}`}
                data-no-document={c.noDocument}
              >
                <Td>
                  <RecordTrigger href={recordHref(path, q, c.id)}>
                    <bdi>{c.beneficiary}</bdi>
                  </RecordTrigger>
                </Td>
                <Td>
                  <bdi dir="ltr">{c.date}</bdi>
                </Td>
                <Td>{t(`categories.${c.category as 'other'}`)}</Td>
                <Td numeric>
                  <Money centimes={c.ttcCentimes} />
                </Td>
                <Td>{t(`modes.${c.mode as 'cash'}`)}</Td>
                <Td>
                  <StatusPill status={PILL[c.status]}>{t(`status.${c.status}`)}</StatusPill>
                  {c.noDocument && (
                    <StatusPill status="late" className="ms-1" data-testid="charge-flag-no-document">
                      {t('noDocument')}
                    </StatusPill>
                  )}
                </Td>
                <Td>{c.preparedBy ?? '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination
        page={page}
        path={path}
        q={q}
        labels={{
          prev: tl('prev'),
          next: tl('next'),
          nav: tl('pageNav'),
          range: tl('range', { from: page.from, to: page.to, total: page.total }),
        }}
      />
      {selected && (
        <ChargeDetails charge={selected} status={PILL[selected.status]} user={user} closeHref={closeHref} />
      )}
      {writes && selectedId === 'new' && (
        <RecordDialog title={t('save')} closeHref={closeHref}>
          <ChargeForm today={today} record={recordChargeAction} />
        </RecordDialog>
      )}
    </div>
  );
}
