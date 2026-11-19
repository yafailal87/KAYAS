import { ParameterSettings } from './parameter-settings';

/** @permission parameters.read checked by ParameterSettings. */
export default async function ParametersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <ParameterSettings locale={locale} business={false} />;
}
