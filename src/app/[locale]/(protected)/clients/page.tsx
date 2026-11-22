import { getTranslations, setRequestLocale } from 'next-intl/server';
import { clientsHref } from '@/i18n/client-paths';
import { getPool } from '@/lib/db/pools';
import { listClients, listZones } from '@/modules/master-data';
import { ClientsManager } from '@/modules/master-data/ui/clients/clients-manager';
import { can } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { ModuleSummary, PageHeader, recordHref } from '@/ui';
import type { SearchParams } from '@/ui/list-model';
import { ClientRecord } from './[id]/client-record';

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
  const [clients, zones] = await Promise.all([
    listClients(getPool('app'), user),
    listZones(getPool('app'), user),
  ]);
  const t = await getTranslations('masterData.clients');
  const labels = await getTranslations('recordList');
  const path = clientsHref(locale);
  const selected = clients.find(({ id }) => id === q.record);
  const active = clients.filter(({ status }) => status === 'active').length;
  return (
    <div>
      <PageHeader title={t('title')} />
      <ModuleSummary
        items={[
          { label: labels('total'), value: clients.length, icon: 'records' },
          { label: labels('active'), value: active, icon: 'active' },
          {
            label: labels('companies'),
            value: clients.filter(({ kind }) => kind === 'company').length,
            icon: 'business',
          },
          { label: labels('archived'), value: clients.length - active, icon: 'archived' },
        ]}
      />
      <ClientsManager
        clients={clients.map(({ id, code, name, kind, status }) => ({ id, code, name, kind, status }))}
        zones={zones.map(({ id, name }) => ({ id, name }))}
        path={path}
        q={listQuery}
        canCreate={can(user.role, 'parties.write')}
        canOverride={can(user.role, 'parties.ice_override')}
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
