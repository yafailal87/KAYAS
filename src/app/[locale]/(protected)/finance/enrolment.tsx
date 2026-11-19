import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getEnv } from '@/lib/server-env';
import { offersFinanceEnrolment } from '@/lib/training';
import type { SessionUser } from '@/modules/platform-security';
import { buttonClass, PageHeader } from '@/ui';

export async function FinanceEnrolment({
  title,
  description,
  locale,
  user,
}: {
  title: string;
  description?: string;
  locale: string;
  user: SessionUser;
}) {
  if (!getEnv().TRAINING_MODE || !offersFinanceEnrolment(user)) notFound();
  const t = await getTranslations('training');
  return (
    <div>
      <PageHeader title={title} description={description} />
      <div className="band">
        <Link href={`/${locale}/enrol`} className={buttonClass('primary')}>
          {t('enrolForFinance')}
        </Link>
      </div>
    </div>
  );
}
