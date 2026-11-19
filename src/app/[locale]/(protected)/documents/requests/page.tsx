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
import { can } from '@/modules/platform-security';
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
  const mine: MyDocumentRequest[] = can(user.role, 'documents.request')
    ? await listMyDocumentRequests(pool, user)
    : [];
  const pending: PendingDocumentRequest[] = can(user.role, 'approvals.read')
    ? await listPendingDocumentRequests(pool, user)
    : [];
  const t = await getTranslations();
  const canConfigure = can(user.role, 'documents.policy') || can(user.role, 'documents.sequence');
  return (
    <div>
      <PageHeader
        title={t('documentRequests.title')}
        description={t('documentRequests.intro')}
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
        canRequest={can(user.role, 'documents.request')}
        canDecide={can(user.role, 'documents.decide')}
        actions={{
          request: requestDocumentAction,
          use: releaseDocumentRequestAction,
          decide: decideDocumentRequestAction,
        }}
      />
    </div>
  );
}
