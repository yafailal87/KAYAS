import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { listCancellations } from '@/modules/operations';
import { CancellationsBoard } from '@/modules/operations/ui/cancellations-board';
import { can } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { buttonClass, PageHeader } from '@/ui';
import { candidatesAction, decideCaseAction } from './actions';

/** Open and decided cancellation cases (REQUIREMENTS-V1 §8). */
export default async function CancellationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!getEnv().CANCELLATIONS_ENABLED) notFound();
  const user = await requirePagePermission(locale, 'cancellations.read');
  const cases = await listCancellations(getPool('app'), user);
  const t = await getTranslations();
  return (
    <div>
      <PageHeader
        title={t('cancellations.title')}
        description={t('cancellations.intro')}
        actions={
          can(user.role, 'cancellations.policy') && (
            <Link
              href={`/${locale}/configuration/cancellations`}
              className={buttonClass('secondary')}
              data-testid="cancellation-configuration-shortcut"
            >
              {t('configuration.cancellationSettings')}
            </Link>
          )
        }
      />
      <CancellationsBoard
        cases={cases}
        canDecide={can(user.role, 'cancellations.decide')}
        decide={decideCaseAction}
        candidates={candidatesAction}
      />
    </div>
  );
}
