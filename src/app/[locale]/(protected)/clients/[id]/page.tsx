import { ClientRecord } from './client-record';

/** @permission parties.read (checked by ClientRecord) */
export default async function ClientPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  return <ClientRecord locale={locale} id={id} />;
}
