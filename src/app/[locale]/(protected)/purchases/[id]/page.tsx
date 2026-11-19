import { PurchaseRecord } from './purchase-record';

/** @permission purchases.read_money — checked by PurchaseRecord for both detail views. */
export default async function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  return <PurchaseRecord locale={locale} id={id} />;
}
