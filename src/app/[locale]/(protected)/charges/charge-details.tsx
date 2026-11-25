import { getTranslations } from 'next-intl/server';
import type { ChargeView } from '@/modules/ledger';
import { ChargeActions } from '@/modules/ledger/ui/charges/charge-actions';
import { canActor, type SessionUser } from '@/modules/platform-security';
import { Money, RecordDialog, StatusPill, type PillStatus } from '@/ui';
import { addDocumentAction, decideChargeAction, payChargeAction } from './actions';

export async function ChargeDetails({
  charge,
  status,
  user,
  closeHref,
}: {
  charge: ChargeView;
  status: PillStatus;
  user: SessionUser;
  closeHref: string;
}) {
  const t = await getTranslations('ledger.charges');
  const fields = [
    { label: t('date'), value: <bdi dir="ltr">{charge.date}</bdi> },
    { label: t('category'), value: t(`categories.${charge.category as 'other'}`) },
    { label: t('mode'), value: t(`modes.${charge.mode as 'cash'}`) },
    { label: t('ht'), value: <Money centimes={charge.htCentimes} /> },
    { label: t('vat'), value: <Money centimes={charge.vatCentimes} /> },
    { label: t('ttc'), value: <Money centimes={charge.ttcCentimes} /> },
    { label: t('preparedBy'), value: <bdi>{charge.preparedBy ?? '—'}</bdi> },
    { label: t('documentRef'), value: <bdi>{charge.documentRef ?? '—'}</bdi> },
  ];

  return (
    <RecordDialog title={<bdi>{charge.beneficiary}</bdi>} closeHref={closeHref}>
      <div className="space-y-5" data-testid="charge-detail">
        <div className="flex flex-wrap gap-2">
          <StatusPill status={status}>{t(`status.${charge.status}`)}</StatusPill>
          {charge.noDocument && <StatusPill status="late">{t('noDocument')}</StatusPill>}
        </div>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="field-label text-muted">{label}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ))}
          {charge.note && (
            <div className="col-span-full min-w-0">
              <dt className="field-label text-muted">{t('note')}</dt>
              <dd className="wrap-anywhere">
                <bdi>{charge.note}</bdi>
              </dd>
            </div>
          )}
        </dl>
        <ChargeActions
          id={charge.id}
          status={charge.status}
          canDecide={canActor(user, 'charges.decide')}
          canWrite={canActor(user, 'charges.write')}
          isOwner={user.role === 'owner' || user.role === 'app_admin'}
          noDocument={charge.noDocument}
          decide={decideChargeAction}
          pay={payChargeAction}
          addDocument={addDocumentAction}
        />
      </div>
    </RecordDialog>
  );
}
