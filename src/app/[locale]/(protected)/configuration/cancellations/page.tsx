import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { getCancellationPolicy } from '@/modules/operations';
import { CancellationPolicyForm } from '@/modules/operations/ui/cancellation-policy-form';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { PageHeader } from '@/ui';
import { setPolicyAction } from '../../cancellations/actions';

export default async function CancellationSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!getEnv().CANCELLATIONS_ENABLED) notFound();
  const user = await requirePagePermission(locale, 'cancellations.policy');
  if (!canActor(user, 'cancellations.read')) notFound();
  const policy = await getCancellationPolicy(getPool('app'), user);
  const t = await getTranslations('configuration');
  return (
    <div>
      <PageHeader title={t('cancellationSettings')} />
      <CancellationPolicyForm policy={policy} save={setPolicyAction} />
    </div>
  );
}
