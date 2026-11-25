import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import {
  listMyDocumentRequests,
  listPendingDocumentRequests,
  type MyDocumentRequest,
  type PendingDocumentRequest,
} from '@/modules/ledger';
import { DocumentRequestsBoard } from '@/modules/ledger/ui/document-requests-board';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { buttonClass, PageHeader } from '@/ui';
import { decideDocumentRequestAction, requestDocumentAction, releaseDocumentRequestAction } from './actions';

/** The approval gate for documents a customer or supplier asks for (R7, §9). */
export default async function DocumentRequestsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!getEnv().DOCUMENTS_V1_ENABLED) notFound();
  const user = await requirePagePermission(locale, 'documents.read');
  const pool = getPool('app');
  const mine: MyDocumentRequest[] = canActor(user, 'documents.request')
    ? await listMyDocumentRequests(pool, user)
    : [];
  const pending: PendingDocumentRequest[] = canActor(user, 'approvals.read')
    ? await listPendingDocumentRequests(pool, user)
    : [];
  const t = await getTranslations();
  const canConfigure = canActor(user, 'documents.policy') || canActor(user, 'documents.sequence');
  return (
    <div>
      <PageHeader
        title={t('documentRequests.title')}
        actions={
          canConfigure && (
            <Link
              href={`/${locale}/configuration/invoicing`}
              className={buttonClass('secondary')}
              data-testid="invoicing-configuration-shortcut"
            >
              {t('configuration.invoiceSettings')}
            </Link>
          )
        }
      />
      <DocumentRequestsBoard
        mine={mine}
        pending={pending}
        canRequest={canActor(user, 'documents.request')}
        canDecide={canActor(user, 'documents.decide')}
        actions={{
          request: requestDocumentAction,
          use: releaseDocumentRequestAction,
          decide: decideDocumentRequestAction,
        }}
      />
    </div>
  );
}
