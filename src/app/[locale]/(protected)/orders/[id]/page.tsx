import { OrderDetails } from '../order-details';

/** @permission orders.read_money is enforced by the shared OrderDetails component. */
export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  return <OrderDetails locale={locale} id={id} />;
}
