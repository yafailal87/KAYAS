import { z } from 'zod';

const key = z.string().min(1).max(250);
const label = z.string().min(1).max(250);
const code = z.string().min(1).max(100).nullable();
const day = z.iso.date();
const count = z.int().nonnegative();

export const localPilotReviewSchema = z.object({
  clients: z.array(
    z.object({
      key,
      plant: z.enum(['TETOUAN', 'CHEFCHN']),
      code,
      name: label,
      provisional: z.boolean(),
      sites: z.array(z.object({ key, code, name: label })),
      deliveries: z.array(
        z.object({
          bl: z.string().min(1).max(100),
          date: day,
          siteKey: key.nullable(),
          volumeL: z.int().positive(),
          concreteType: code,
        }),
      ),
      invoices: z.array(z.object({ number: key, date: day, amountCentimes: z.int() })),
    }),
  ),
  stats: z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    clients: count,
    sites: count,
    deliveries: count,
    invoices: count,
    unresolvedInvoices: count,
  }),
});

export type LocalPilotReview = z.infer<typeof localPilotReviewSchema>;
export type LocalPilotClient = LocalPilotReview['clients'][number];
