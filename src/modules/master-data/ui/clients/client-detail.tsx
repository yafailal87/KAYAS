'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { archiveClientAction, updateClientAction } from './actions';
import { ClientForm, type ClientFormValues } from './client-form';

/** Edit form for one client, plus the archive button for owner/partner. Archived clients are shown read-only. */
export function ClientDetail({
  id,
  initial,
  archived,
  zones,
  canOverride,
  canArchive,
  compact = false,
  canEdit = !archived,
}: {
  id: string;
  initial: ClientFormValues;
  archived: boolean;
  zones: { id: string; name: string }[];
  canOverride: boolean;
  canArchive: boolean;
  compact?: boolean;
  canEdit?: boolean;
}) {
  const t = useTranslations('masterData.clients');
  const router = useRouter();
  const [error, setError] = useState(false);

  async function archive() {
    const result = await archiveClientAction(id);
    if (result.ok) return router.refresh();
    setError(true);
  }

  const archiveButton = !archived && canArchive && (
    <button
      type="button"
      onClick={() => void archive()}
      className="btn btn-danger btn-sm"
      data-testid="client-archive"
    >
      {t('archive')}
    </button>
  );
  const fields = [
    [t('name'), initial.name],
    [t('kind'), t(initial.kind === 'company' ? 'kindCompany' : 'kindPerson')],
    [t('ice'), initial.ice],
    [t('contactName'), initial.contactName],
    [t('phone'), initial.phone],
    [t('billingEmail'), initial.billingEmail],
    ...(initial.kind === 'company' ? [[t('billingAddress'), initial.billingAddress]] : []),
    [t('defaultZone'), zones.find(({ id }) => id === initial.defaultZoneId)?.name],
    [t('paymentTerms'), String(initial.paymentTermsDays)],
    [t('notes'), initial.notes],
  ];

  return (
    <div className={compact ? 'space-y-2' : 'mt-6 space-y-4'}>
      {archived && (
        <p role="status" className="text-sm text-muted" data-testid="client-archived">
          {t('archivedNotice')}
        </p>
      )}
      {!archived && canEdit ? (
        <ClientForm
          initial={initial}
          zones={zones}
          submitLabel={t('save')}
          canOverride={canOverride}
          onSubmit={(input) => updateClientAction(id, input)}
          testId="client-edit"
          compact={compact}
          secondaryAction={compact && archiveButton}
        />
      ) : (
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-muted">{label}</dt>
              <dd className="whitespace-pre-wrap break-words">
                <bdi>{value || '—'}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {(!compact || !canEdit) && archiveButton}
      {error && (
        <p role="alert" className="text-sm">
          {t('error')}
        </p>
      )}
    </div>
  );
}
