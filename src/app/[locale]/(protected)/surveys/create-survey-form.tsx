'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button, CreateButton, PageHeader } from '@/ui';
import { createSurveyAction } from './actions';

export function CreateSurveyForm({ audiences }: { audiences: readonly string[] }) {
  const t = useTranslations('surveys');
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <CreateButton
            label={t('create')}
            onClick={() => setOpen((shown) => !shown)}
            aria-expanded={open}
            aria-controls={id}
            data-testid="survey-add"
          />
        }
      />
      <form
        id={id}
        hidden={!open}
        action={createSurveyAction}
        className="module-surface space-y-2 p-4 text-sm"
        data-testid="survey-create"
      >
        <h2 className="text-lg font-semibold">{t('create')}</h2>
        <input name="title" placeholder={t('titleField')} required className="w-full max-w-xs" />
        <select name="audience">
          {audiences.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <textarea
          name="questions"
          rows={4}
          required
          placeholder={t('questionsHint')}
          className="block w-full max-w-xl"
        />
        <Button type="submit">{t('createButton')}</Button>
      </form>
    </>
  );
}
