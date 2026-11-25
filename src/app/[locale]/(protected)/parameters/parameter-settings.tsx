import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { z } from 'zod';
import { getPool } from '@/lib/db/pools';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/auth/page-guard';
import { PARAMETER_KEYS, PARAMETERS, type ParameterKey } from '@/modules/platform-security/domain/parameters';
import { readParameters } from '@/modules/platform-security/service/parameter-service';
import { type ParameterRow, ParametersForm } from '@/modules/platform-security/ui/parameters/parameters-form';
import { PageHeader } from '@/ui';

function bounds(schema: z.ZodType): { min?: number; max?: number } {
  const def = schema as unknown as { minValue?: number | null; maxValue?: number | null };
  return { min: def.minValue ?? undefined, max: def.maxValue ?? undefined };
}

function isTechnical(key: ParameterKey) {
  return key.startsWith('auth.') || key.startsWith('assistant.') || key === 'upload_max_bytes';
}

export async function ParameterSettings({ locale, business }: { locale: string; business: boolean }) {
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'parameters.read');
  const values = await readParameters(getPool('auth'));
  const rows: ParameterRow[] = PARAMETER_KEYS.filter((key) => isTechnical(key) !== business).map((key) => {
    const value = values[key];
    if (typeof value === 'number') return { key, value, kind: 'number', ...bounds(PARAMETERS[key].schema) };
    return { key, value, kind: key.startsWith('clock.job.') ? 'time' : 'text' };
  });
  const t = await getTranslations();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t(business ? 'configuration.businessRules' : 'parameters.title')} />
      {business && (
        <p className="mt-2 text-sm text-muted" data-testid="restart-note">
          {t('parameters.restartNote')}
        </p>
      )}
      <ParametersForm rows={rows} editable={canActor(user, 'parameters.write')} />
    </div>
  );
}
