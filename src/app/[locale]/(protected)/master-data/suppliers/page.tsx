import { setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { listSuppliers } from '@/modules/master-data';
import { SuppliersManager } from '@/modules/master-data/ui/suppliers/suppliers-manager';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';

export default async function SuppliersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'parties.read');
  const suppliers = await listSuppliers(getPool('app'), user);
  return (
    <div>
      <SuppliersManager
        suppliers={suppliers.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          category: s.category,
          ice: s.ice ?? '',
          phone: s.phone ?? '',
          paymentTermsDays: s.paymentTermsDays,
          leadTimeDays: s.leadTimeDays,
          status: s.status,
        }))}
        canWrite={canActor(user, 'parties.write')}
        canArchive={canActor(user, 'parties.archive')}
      />
    </div>
  );
}
