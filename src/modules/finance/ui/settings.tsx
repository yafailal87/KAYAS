'use client';
import { Field, Input } from '@/ui';
import { Form, Picker, TextField, val } from './forms';
import { financeLabels } from './labels';

export function FinanceSettings({
  plants,
  locale,
}: {
  plants: { id: string; name: string }[];
  locale: 'fr' | 'ar';
}) {
  const l = financeLabels[locale];
  return (
    <div className="finance-workspace">
      <section className="space-y-4">
        <Form
          id="finance-category"
          title={l.category}
          createLabel={l.createCategory}
          l={l}
          build={(d) => ({
            action: 'category',
            code: val(d, 'code'),
            label: val(d, 'label'),
            nature: val(d, 'nature'),
            kind: val(d, 'kind'),
          })}
        >
          <TextField name="code" label={l.reference} />
          <TextField name="label" label={l.label} />
          <Picker
            name="nature"
            label={l.kind}
            options={[
              { id: 'fixed', label: l.fixed },
              { id: 'variable', label: l.variable },
            ]}
          />
          <Picker
            name="kind"
            label={l.kind}
            options={[
              { id: 'expense', label: l.expense },
              { id: 'pumping', label: l.pumping },
            ]}
          />
        </Form>
        <Form
          id="finance-allocation"
          title={l.allocation}
          createLabel={l.createAllocation}
          l={l}
          build={(d) => ({
            action: 'allocation',
            label: val(d, 'label'),
            weights: Object.fromEntries(plants.map((p) => [p.id, Number(val(d, p.id))])),
          })}
        >
          <TextField name="label" label={l.label} />
          {plants.map((p) => (
            <Field key={p.id} label={`${p.name} — ${l.weight}`}>
              <Input name={p.id} type="number" min={0} step={1} defaultValue={1} required />
            </Field>
          ))}
        </Form>
        <Form
          id="finance-policy"
          title={l.leasing}
          l={l}
          endpoint="/api/finance-configuration"
          build={(d) => ({
            action: 'configure',
            enabled: true,
            leasingTreatment: val(d, 'leasingTreatment'),
          })}
        >
          <Picker
            name="leasingTreatment"
            label={l.leasing}
            options={[
              { id: 'expense', label: l.expensePolicy },
              { id: 'principal_interest', label: l.interestPolicy },
            ]}
          />
        </Form>
      </section>
    </div>
  );
}
