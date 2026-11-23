import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { clientsHref } from '@/i18n/client-paths';
import { getPool } from '@/lib/db/pools';
import { listClientDirectoryFinance } from '@/modules/ledger';
import { listClients, listZones } from '@/modules/master-data';
import { ClientsManager } from '@/modules/master-data/ui/clients/clients-manager';
import { can } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { ModuleSummary, recordHref } from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { ClientRecord } from './[id]/client-record';
import { loadWorkingClientIds } from './client-activity-data';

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
    Object.entries(q).filter(([key]) => key !== 'tab' && !key.startsWith('clientOps')),
  );
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'parties.read');
  const pool = getPool('app');
  const [clients, zones, clock, labels] = await Promise.all([
    listClients(pool, user),
    listZones(pool, user),
    getRequestClock(),
    getTranslations('recordList'),
  ]);
  const active = clients.filter(({ status }) => status === 'active');
  const showActivityFilters = can(user.role, 'orders.chain');
  const showFinance = can(user.role, 'statements.client') && can(user.role, 'instruments.read_in');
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
  const selected = clients.find(({ id }) => id === q.record);
  return (
    <div>
      <ClientsManager
        summary={
          <ModuleSummary
            items={[
              { label: labels('total'), value: clients.length, icon: 'records' },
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
        clients={clients.map(({ id, code, name, kind, status }) => ({
          id,
          code,
          name,
          kind,
          status,
          activity:
            workingIds && status === 'active' ? (workingIds.has(id) ? 'ongoing' : 'dormant') : undefined,
          ...finance?.get(id),
        }))}
        zones={zones.map(({ id, name }) => ({ id, name }))}
        path={path}
        q={listQuery}
        canCreate={can(user.role, 'parties.write')}
        canOverride={can(user.role, 'parties.ice_override')}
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
        />
      )}
    </div>
  );
}
