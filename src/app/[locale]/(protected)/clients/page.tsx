import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { loadKayasHistory, loadLocalPilot, loadPublicKayasHistory } from '@/app/shell/crm/local-pilot-data';
import { clientsHref } from '@/i18n/client-paths';
import { getPool } from '@/lib/db/pools';
import { hostedKayasArchiveEnabled, kayasPublicArchiveEnabled } from '@/lib/kayas-archive-profile';
import type { KayasHistoryClient } from '@/lib/kayas-history';
import { localPilotEnabled } from '@/lib/local-pilot';
import { listClientDirectoryFinance } from '@/modules/ledger';
import { listClients, listZones } from '@/modules/master-data';
import { ClientsManager, type ClientListRow } from '@/modules/master-data/ui/clients/clients-manager';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { ModuleSummary, recordHref } from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { ClientRecord } from './[id]/client-record';
import { listArchiveClientLinks } from './archive-client-links';
import { loadWorkingClientIds } from './client-activity-data';
import { KayasArchivedClientRecord, KayasHistoryClients } from './kayas-history-clients';
import { LocalPilotClients } from './local-pilot-clients';

export default async function ClientsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const q = await searchParams;
  const listQuery = Object.fromEntries(
    Object.entries(q).filter(
      ([key]) => !['tab', 'archiveTab', 'archiveSite'].includes(key) && !key.startsWith('clientOps'),
    ),
  );
  setRequestLocale(locale);
  if (kayasPublicArchiveEnabled()) {
    const review = await loadPublicKayasHistory();
    if (!review) notFound();
    return <KayasHistoryClients locale={locale} query={q} review={review} user={null} />;
  }
  const user = await requirePagePermission(locale, 'parties.read');
  const editor = user.publicEditor === true;
  const pilot = localPilotEnabled();
  const hosted = hostedKayasArchiveEnabled();
  const history = await loadKayasHistory(user);
  if (history && (editor ? q.view === 'unmatched' || q.view === 'purchases' : q.view !== 'live')) {
    return (
      <KayasHistoryClients locale={locale} query={q} review={history} user={user} showLiveLink={hosted} />
    );
  }
  if (pilot && q.view !== 'live') {
    return (
      <LocalPilotClients
        locale={locale}
        query={q}
        review={await loadLocalPilot(user)}
        showFinance={canActor(user, 'statements.client')}
      />
    );
  }
  const pool = getPool('app');
  const [clients, zones, clock, labels, archiveLinks] = await Promise.all([
    listClients(pool, user),
    listZones(pool, user),
    getRequestClock(),
    getTranslations('recordList'),
    editor && history ? listArchiveClientLinks(user) : new Map<string, string>(),
  ]);
  const active = clients.filter(({ status }) => status === 'active');
  const showActivityFilters = canActor(user, 'orders.chain');
  const showFinance = canActor(user, 'statements.client') && canActor(user, 'instruments.read_in');
  const today = clock.today();
  const [workingIds, finance] = await Promise.all([
    showActivityFilters
      ? loadWorkingClientIds(pool, user, { clientIds: active.map(({ id }) => id), today })
      : undefined,
    showFinance
      ? listClientDirectoryFinance(pool, user, { clientIds: clients.map(({ id }) => id), today })
      : undefined,
  ]);
  const path = clientsHref(locale);
  const archived = editor ? (history?.clients ?? []) : [];
  const archiveByLiveId = new Map<string, KayasHistoryClient>();
  for (const archiveClient of archived) {
    const id = archiveLinks.get(archiveClient.key);
    if (id) archiveByLiveId.set(id, archiveClient);
  }
  const selectedArchive = archived.find(({ key }) => key === q.record);
  const selectedId = selectedArchive ? archiveLinks.get(selectedArchive.key) : q.record;
  const selected = clients.find(({ id }) => id === selectedId);
  const selectedHistory = selected && archiveByLiveId.get(selected.id);
  const archiveRows: ClientListRow[] = archived
    .filter(({ key }) => !archiveLinks.has(key))
    .map(({ key, code, name }) => ({ id: key, code: code ?? '', name, kind: null, status: null }));
  const archiveLabels = !editor && (pilot || history) ? await getTranslations('historyImport.archive') : null;
  const zoneOptions = zones.map(({ id, name }) => ({ id, name }));
  const canWrite = canActor(user, 'parties.write');
  const canOverride = canActor(user, 'parties.ice_override');
  return (
    <div>
      {archiveLabels && (
        <Link href={path} className="text-sm underline" prefetch={false}>
          {archiveLabels('history')}
        </Link>
      )}
      <ClientsManager
        summary={
          <ModuleSummary
            items={[
              { label: labels('total'), value: clients.length + archiveRows.length, icon: 'records' },
              { label: labels('active'), value: active.length, icon: 'active' },
              {
                label: labels('companies'),
                value: clients.filter(({ kind }) => kind === 'company').length,
                icon: 'business',
              },
              { label: labels('archived'), value: clients.length - active.length, icon: 'archived' },
            ]}
          />
        }
        clients={[
          ...clients.map(({ id, code, name, kind, status }): ClientListRow => ({
            id,
            code,
            archiveCode: archiveByLiveId.get(id)?.code,
            name,
            kind,
            status,
            activity:
              workingIds && status === 'active' ? (workingIds.has(id) ? 'ongoing' : 'dormant') : undefined,
            ...finance?.get(id),
          })),
          ...archiveRows,
        ]}
        zones={zoneOptions}
        path={path}
        q={listQuery}
        canCreate={canWrite}
        canOverride={canOverride}
        showActivityFilters={showActivityFilters}
        showFinance={showFinance}
      />
      {selected && (
        <ClientRecord
          key={selected.id}
          locale={locale}
          id={selected.id}
          closeHref={recordHref(path, listQuery)}
          query={q}
          archive={selectedHistory ? { client: selectedHistory, filters: listQuery } : undefined}
        />
      )}
      {!selected && selectedArchive && (
        <KayasArchivedClientRecord
          key={selectedArchive.key}
          locale={locale}
          client={selectedArchive}
          user={user}
          filters={listQuery}
          query={q}
          edit={canWrite ? { zones: zoneOptions, canOverride } : undefined}
        />
      )}
    </div>
  );
}
