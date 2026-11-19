import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { listPlants } from '@/modules/master-data';
import { getStockLevels } from '@/modules/operations';
import { formatStockQty } from '@/modules/operations/ui/format';
import { ThresholdForm } from '@/modules/operations/ui/threshold-form';
import { requirePagePermission } from '@/modules/platform-security/next';
import { buttonClass, EmptyState, PageHeader, Table, Td, Th } from '@/ui';
import { thresholdAction } from '../../stock/actions';

export default async function StockThresholdsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ plant?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { plant } = await searchParams;
  const user = await requirePagePermission(locale, 'stock.threshold');
  const pool = getPool('app');
  const plants = (await listPlants(pool, user)).filter((item) => item.status === 'active');
  const selected = plants.find((item) => item.id === plant) ?? plants[0];
  const levels = await getStockLevels(pool, user, { plantId: selected?.id });
  const t = await getTranslations('operations.stock');
  const settings = await getTranslations('configuration');
  const stockHref = `/${locale}/stock${selected ? `?plant=${selected.id}` : ''}`;

  return (
    <div>
      <PageHeader
        title={settings('stockThresholds')}
        actions={
          <Link href={stockHref} className={buttonClass('secondary')}>
            {t('title')}
          </Link>
        }
      />
      {plants.length > 0 && (
        <nav
          aria-label={t('plants')}
          className="mb-4 flex flex-wrap gap-2"
          data-testid="stock-threshold-plants"
        >
          {plants.map((item) => (
            <Link
              key={item.id}
              href={`/${locale}/configuration/stock?plant=${item.id}`}
              aria-current={selected?.id === item.id ? 'page' : undefined}
              className={buttonClass(selected?.id === item.id ? 'primary' : 'secondary')}
            >
              {item.name}
            </Link>
          ))}
        </nav>
      )}
      {levels.length === 0 ? (
        <EmptyState title={t('none')} />
      ) : (
        <Table data-testid="stock-threshold-settings-table">
          <thead>
            <tr>
              <Th>{t('component')}</Th>
              <Th numeric>{t('threshold')}</Th>
              <Th>{t('setThreshold')}</Th>
            </tr>
          </thead>
          <tbody>
            {levels.map((level) => {
              const threshold =
                level.lowThreshold === null ? null : formatStockQty(level.lowThreshold, level.baseUnit);
              return (
                <tr key={level.componentId}>
                  <Td>{locale === 'ar' || locale === 'ary' ? level.nameAr : level.nameFr}</Td>
                  <Td numeric>{threshold ? `${threshold.value} ${threshold.unit}` : '—'}</Td>
                  <Td>
                    <ThresholdForm
                      key={selected?.id ?? 'default'}
                      componentId={level.componentId}
                      baseUnit={level.baseUnit}
                      plantId={selected?.id}
                      save={thresholdAction}
                    />
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
