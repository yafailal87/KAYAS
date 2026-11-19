'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { StepUpDialog } from '@/modules/platform-security/ui/step-up-dialog';
import { Button } from '@/ui';

type Policy = { plantMayDecide: boolean; clientCharged: boolean };
type Result = { ok: true } | { ok: false; error: string };

export function CancellationPolicyForm({
  policy,
  save,
}: {
  policy: Policy;
  save: (input: Policy) => Promise<Result>;
}) {
  const t = useTranslations('cancellations');
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [retry, setRetry] = useState<Policy | null>(null);

  async function submit(input: Policy) {
    const result = await save(input);
    if (!result.ok && result.error === 'STEP_UP_REQUIRED') {
      setRetry(input);
      return;
    }
    setMessage(result.ok ? null : t(`errors.${result.error}` as never));
    if (result.ok) router.refresh();
  }

  return (
    <>
      <form
        className="form-band max-w-2xl space-y-4 p-4 sm:p-5"
        data-testid="cancellation-policy"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void submit({
            plantMayDecide: data.get('plantMayDecide') === 'on',
            clientCharged: data.get('clientCharged') === 'on',
          });
        }}
      >
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="plantMayDecide" defaultChecked={policy.plantMayDecide} />
          {t('policy.plantMayDecide')}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="clientCharged" defaultChecked={policy.clientCharged} />
          {t('policy.clientCharged')}
        </label>
        <Button type="submit">{t('policy.save')}</Button>
        {message && (
          <p role="alert" className="text-sm text-danger" data-testid="cancellations-error">
            {message}
          </p>
        )}
      </form>
      {retry && (
        <StepUpDialog
          onVerified={() => {
            setRetry(null);
            void submit(retry);
          }}
          onCancel={() => setRetry(null)}
        />
      )}
    </>
  );
}
