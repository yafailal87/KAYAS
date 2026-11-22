import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { ReminderView } from '@/modules/ledger';
import { ReminderForm } from '@/modules/ledger/ui/reminders/reminder-form';
import { StatusPill } from '@/ui';
import { logReminderAction } from '../../reminders/actions';
import type { ClientFinanceData } from './client-finance';
import type { loadClientOperations } from './client-operations-data';

type Operations = Awaited<ReturnType<typeof loadClientOperations>>;

export async function ClientFollowUp({
  locale,
  clientId,
  clientCode,
  notes,
  operations,
  finance,
  reminders,
  canLogReminder,
}: {
  locale: string;
  clientId: string;
  clientCode: string;
  notes: string | null;
  operations: Operations;
  finance: ClientFinanceData | null;
  reminders: ReminderView[] | null;
  canLogReminder: boolean;
}) {
  const [t, client, cancellations, relance] = await Promise.all([
    getTranslations('masterData.clients.followUp'),
    getTranslations('masterData.clients'),
    getTranslations('cancellations'),
    getTranslations('ledger.reminders'),
  ]);
  const actions: { href?: string; label: ReactNode }[] = [];
  if (operations.openIncidentsCount && operations.openIncidentsCount > 0) {
    actions.push({
      href: `/${locale}/cancellations`,
      label: t('reviewIncidents', { count: operations.openIncidentsCount }),
    });
  }
  if (finance?.overdueCentimes && finance.overdueCentimes > 0) {
    actions.push({ href: `/${locale}/statements/client/${clientId}`, label: t('reviewOverdue') });
  }
  if (operations.unbilledBlCount && operations.unbilledBlCount > 0) {
    actions.push({
      href: `/${locale}/invoices/queue#queue-${encodeURIComponent(clientCode)}`,
      label: t('reviewBilling', { count: operations.unbilledBlCount }),
    });
  }
  if (operations.nextDeliveryDate) {
    actions.push({
      label: (
        <>
          {client('summary.nextDelivery')} <bdi dir="ltr">{operations.nextDeliveryDate}</bdi>
        </>
      ),
    });
  }
  const canReview =
    finance !== null ||
    operations.orders !== null ||
    operations.unbilledBlCount !== null ||
    operations.incidents !== null;
  const activity: { id: string; at: string; content: ReactNode }[] = [
    ...(operations.incidents ?? []).map((incident) => ({
      id: `incident-${incident.id}`,
      at: incident.openedAt,
      content: (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span>{cancellations(`case.${incident.caseNo}`)}</span>
            <StatusPill status={incident.status === 'open' ? 'due' : 'neutral'}>
              {cancellations(incident.status === 'open' ? 'open' : 'decided')}
            </StatusPill>
          </div>
          <p className="text-sm text-muted">
            <bdi dir="ltr">{incident.orderCode}</bdi>
            {incident.blNo && (
              <>
                {' '}
                · <bdi dir="ltr">{incident.blNo}</bdi>
              </>
            )}
            {incident.decision && <> · {cancellations(`decision.${incident.decision}`)}</>}
          </p>
        </>
      ),
    })),
    ...(reminders ?? []).map((reminder) => ({
      id: `reminder-${reminder.id}`,
      at: reminder.createdAt,
      content: (
        <>
          <p className="text-sm text-muted">
            {relance('link')}
            {reminder.byName && (
              <>
                {' '}
                · <bdi>{reminder.byName}</bdi>
              </>
            )}
          </p>
          <p className="whitespace-pre-wrap break-words">
            <bdi>{reminder.note}</bdi>
          </p>
        </>
      ),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="client-record-sections">
      {canReview && (
        <section className="client-follow-up-actions">
          <h2>{t('actions')}</h2>
          {actions.length > 0 ? (
            <ul>
              {actions.map(({ href, label }) => (
                <li key={href ?? 'next-delivery'}>
                  {href ? (
                    <Link href={href} prefetch={false} className="underline">
                      {label}
                    </Link>
                  ) : (
                    label
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="client-record-empty">{t('noActions')}</p>
          )}
        </section>
      )}
      <section>
        <h2>{t('notes')}</h2>
        <p className={notes ? 'whitespace-pre-wrap break-words text-sm' : 'client-record-empty'}>
          {notes ? <bdi>{notes}</bdi> : t('noNotes')}
        </p>
      </section>
      {(operations.incidents !== null || reminders !== null) && (
        <section>
          <h2>{t('history')}</h2>
          {canLogReminder && <ReminderForm clientId={clientId} log={logReminderAction} />}
          {activity.length === 0 ? (
            <p className="client-record-empty">{t('noHistory')}</p>
          ) : (
            <ol className="client-follow-up-history">
              {activity.map(({ id, at, content }) => (
                <li key={id}>
                  <time className="num text-sm text-muted" dateTime={at} dir="ltr">
                    {at.slice(0, 10)}
                  </time>
                  <div>{content}</div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
