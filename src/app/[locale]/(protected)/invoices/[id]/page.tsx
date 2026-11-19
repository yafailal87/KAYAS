import { InvoiceRecord } from './invoice-record';

/** @permission invoices.read — checked by InvoiceRecord for both detail views. */
export default async function InvoiceDocumentPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  return <InvoiceRecord locale={locale} id={id} />;
}
