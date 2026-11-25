import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { listTruckStatusLog, listTrucks } from '@/modules/master-data';
import { TrucksManager } from '@/modules/master-data/ui/trucks/trucks-manager';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { PageHeader } from '@/ui';

export default async function TrucksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'trucks.read');
  const trucks = await listTrucks(getPool('app'), user);
  const logs = Object.fromEntries(
    await Promise.all(
      trucks.map(
        async (truck) => [truck.id, await listTruckStatusLog(getPool('app'), user, truck.id)] as const,
      ),
    ),
  );
  const t = await getTranslations('masterData.trucks');
  return (
    <div>
      <PageHeader title={t('title')} />
      <TrucksManager
        trucks={trucks}
        logs={logs}
        canEdit={canActor(user, 'trucks.write')}
        canLog={canActor(user, 'trucks.status.write')}
      />
    </div>
  );
}
