import { QuoteRecord } from './quote-record';

/** @permission quotes.read — checked by QuoteRecord for both detail views. */
export default async function QuoteDocumentPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  return <QuoteRecord locale={locale} id={id} />;
}
