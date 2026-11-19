'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Field, Input, Select } from '@/ui';
import type { InvoiceTiming } from '../service/document-request-service';

type Result = { ok: true } | { ok: false; error: string };

export function InvoiceSettingsForm({
  timing,
  sequenceYear,
  setTiming,
  setSequence,
}: {
  timing: InvoiceTiming | undefined;
  sequenceYear: number | undefined;
  setTiming: (timing: string) => Promise<Result>;
  setSequence: (input: { year: number; last: number }) => Promise<Result>;
}) {
  const t = useTranslations('documentRequests');
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);

  function finish(result: Result) {
    setMessage(result.ok ? null : t(`errors.${result.error}` as never));
    if (result.ok) router.refresh();
  }

  return (
    <section className="form-band max-w-2xl space-y-4 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{t('policy')}</h2>
      {timing !== undefined && (
        <Field label={t('timing.label')} className="max-w-sm">
          <Select
            defaultValue={timing}
            data-testid="invoice-timing"
            onChange={async (event) => finish(await setTiming(event.target.value))}
          >
            {(['per_delivery', 'monthly', 'full_payment'] as const).map((value) => (
              <option key={value} value={value}>
                {t(`timing.${value}`)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {sequenceYear !== undefined && (
        <form
          className="flex flex-wrap items-end gap-3"
          data-testid="invoice-sequence"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            finish(await setSequence({ year: Number(data.get('year')), last: Number(data.get('last')) }));
          }}
        >
          <Field label={t('sequence.year')}>
            <Input
              name="year"
              type="number"
              min={2000}
              max={2999}
              defaultValue={sequenceYear}
              required
              dir="ltr"
            />
          </Field>
          <Field label={t('sequence.last')}>
            <Input name="last" type="number" min={1} max={99_999_999} required dir="ltr" />
          </Field>
          <Button type="submit">{t('sequence.save')}</Button>
        </form>
      )}
      {message && (
        <p role="alert" className="text-sm text-danger" data-testid="document-requests-error">
          {message}
        </p>
      )}
    </section>
  );
}
