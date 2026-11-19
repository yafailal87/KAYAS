import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { canFinance, financeEnabled } from '@/modules/finance';
import { financeLabels } from '@/modules/finance/ui/labels';
import { FinanceSettings } from '@/modules/finance/ui/settings';
import { listPlants } from '@/modules/master-data';
import { currentRenderAuthState } from '@/modules/platform-security/next';
import { buttonClass, PageHeader } from '@/ui';
import { FinanceEnrolment } from '../../finance/enrolment';

// @permission finance.write. Settings use the same environment switch, database switch and 2FA gate as the finance workspace.
export default async function FinanceSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const language = locale === 'ar' || locale === 'ary' ? 'ar' : 'fr';
  const pool = getPool('app');
  const state = await currentRenderAuthState();
  if (
    state.kind !== 'authenticated' ||
    !canFinance(state.user.role, 'finance.write') ||
    !getEnv().FINANCE_ENABLED ||
    !(await financeEnabled(pool))
  )
    notFound();

  const t = await getTranslations('configuration');
  const title = t('financeSettings');
  if (!state.user.twoFactorEnabled)
    return <FinanceEnrolment title={title} locale={locale} user={state.user} />;

  const { from, to } = await searchParams;
  const period = new URLSearchParams();
  if (typeof from === 'string') period.set('from', from);
  if (typeof to === 'string') period.set('to', to);
  const financeHref = `/${locale}/finance${period.size ? `?${period}` : ''}`;
  const plants = (await listPlants(pool, state.user)).map(({ id, name }) => ({ id, name }));
  return (
    <div>
      <PageHeader
        title={title}
        actions={
          <Link href={financeHref} className={buttonClass('secondary')}>
            {financeLabels[language].title}
          </Link>
        }
      />
      <FinanceSettings plants={plants} locale={language} />
    </div>
  );
}
