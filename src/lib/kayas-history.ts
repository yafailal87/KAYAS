import { z } from 'zod';

const text = z.string().trim().min(1);
const optional = text.nullable();
const count = z.int().nonnegative();
const date = z.iso.date();
const plant = z.enum(['TETOUAN', 'CHEFCHN']);

export const kayasDocumentSchema = z.object({
  kind: z.enum(['quote', 'order', 'invoice', 'payment']),
  number: optional,
  date: date.nullable(),
  client: optional,
  clientCode: optional,
  plant: plant.nullable(),
  site: optional,
  amountCentimes: z.int().nullable(),
  confirmed: z.boolean(),
  source: text,
  supplier: optional.optional(),
  fiscalId: optional.optional(),
  invoiceNumber: optional.optional(),
  basis: optional.optional(),
});

export const kayasDeliverySchema = z.object({
  plant,
  bl: text,
  date,
  client: optional,
  clientCode: optional,
  site: optional,
  siteCode: optional,
  volumeL: count.nullable(),
  verifiedVolumeL: count.nullable().optional(),
  reportVolumeL: count.nullable().optional(),
  reportStatus: optional.optional(),
  reportSource: optional.optional(),
  concreteType: optional,
  status: z.enum(['delivered', 'cancelled', 'unverified']),
  source: text,
});

export const kayasClientReferenceSchema = z.object({
  plant,
  code: text,
  name: text,
  phone: optional.optional(),
  ice: optional.optional(),
  address: optional.optional(),
  source: optional.optional(),
});

export const kayasSiteReferenceSchema = z.object({
  plant,
  code: text,
  name: text,
  clientCode: optional,
  town: optional.optional(),
  phone: optional.optional(),
  source: optional.optional(),
});

const client = kayasClientReferenceSchema.extend({
  code: optional,
  key: text,
  provisional: z.boolean(),
  sites: z.array(kayasSiteReferenceSchema.omit({ clientCode: true }).extend({ key: text, code: optional })),
  deliveries: z.array(kayasDeliverySchema),
  documents: z.array(kayasDocumentSchema),
});

export const kayasHistorySchema = z.object({
  clients: z.array(client),
  unmatched: z.array(kayasDocumentSchema),
  unassignedDeliveries: z.array(kayasDeliverySchema),
  unassignedSites: z.array(kayasSiteReferenceSchema),
  stats: z.object({
    from: date,
    to: date,
    clients: count,
    sites: count,
    deliveries: count,
    quotes: count,
    orders: count,
    invoices: count,
    payments: count,
    confirmedPayments: count,
    unresolvedInvoices: count,
  }),
});

export type KayasHistory = z.infer<typeof kayasHistorySchema>;
export type KayasHistoryClient = z.infer<typeof client>;
export type KayasHistoryDocument = z.infer<typeof kayasDocumentSchema>;
