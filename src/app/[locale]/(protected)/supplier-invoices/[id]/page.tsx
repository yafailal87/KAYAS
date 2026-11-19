import { SupplierInvoiceRecord } from './supplier-invoice-record';

/** @permission supplier_invoices.read — checked by SupplierInvoiceRecord for both detail views. */
export default async function SupplierInvoicePage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  return <SupplierInvoiceRecord locale={locale} id={id} />;
}
