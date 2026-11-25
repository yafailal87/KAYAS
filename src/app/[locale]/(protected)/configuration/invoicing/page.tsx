import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { getInvoiceTiming } from '@/modules/ledger';
import { InvoiceSettingsForm } from '@/modules/ledger/ui/invoice-settings-form';
import { canActor } from '@/modules/platform-security';
import { requireAnyPagePermission } from '@/modules/platform-security/next';
import { PageHeader } from '@/ui';
import { setInvoiceSequenceAction, setInvoiceTimingAction } from '../../documents/requests/actions';

export default async function InvoiceSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!getEnv().DOCUMENTS_V1_ENABLED) notFound();
  const user = await requireAnyPagePermission(locale, ['documents.policy', 'documents.sequence']);
  if (!canActor(user, 'documents.read')) notFound();
  const [timing, clock, t] = await Promise.all([
    canActor(user, 'documents.policy') ? getInvoiceTiming(getPool('app'), user) : undefined,
    canActor(user, 'documents.sequence') ? getRequestClock() : undefined,
    getTranslations('configuration'),
  ]);
  return (
    <div>
      <PageHeader title={t('invoiceSettings')} />
      <InvoiceSettingsForm
        timing={timing}
        sequenceYear={clock ? Number(clock.today().slice(0, 4)) : undefined}
        setTiming={setInvoiceTimingAction}
        setSequence={setInvoiceSequenceAction}
      />
    </div>
  );
}
