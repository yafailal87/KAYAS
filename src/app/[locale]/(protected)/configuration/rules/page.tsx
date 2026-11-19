import { ParameterSettings } from '../../parameters/parameter-settings';

/** @permission parameters.read checked by ParameterSettings. */
export default async function BusinessRulesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <ParameterSettings locale={locale} business />;
}
