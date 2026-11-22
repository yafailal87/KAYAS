import { z } from 'zod';
import { err, ok, type Result } from '@/lib/result';
import {
  iceField,
  nameField,
  NOTES_MAX,
  paymentTermsField,
  phoneField,
  reasonField,
  textField,
} from './party';

export type ClientKind = 'company' | 'person';
export type ClientStatus = 'active' | 'archived';

export interface Client {
  id: string;
  /** CLT-nnn, generated, never changes. */
  code: string;
  name: string;
  kind: ClientKind;
  ice: string | null;
  /** Why this client shares its ICE with another one (owner/partner decision); null otherwise. */
  iceOverrideReason: string | null;
  phone: string | null;
  contactName: string | null;
  defaultZoneId: string | null;
  paymentTermsDays: number;
  notes: string | null;
  status: ClientStatus;
}

const emailField = z
  .string()
  .trim()
  .pipe(z.union([z.literal(''), z.email().max(254)]))
  .optional();

const contactFields = z.object({
  name: nameField,
  role: textField(120),
  phone: phoneField,
  email: emailField,
});

export interface ClientContact {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
}

export interface ClientProfile extends Client {
  billingEmail: string | null;
  billingAddress: string | null;
  additionalContacts: ClientContact[];
}

const clientContactMutationSchema = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('add'), values: contactFields }),
  z.object({ operation: z.literal('edit'), id: z.uuid(), values: contactFields }),
  z.object({ operation: z.literal('remove'), id: z.uuid() }),
]);

export function parseClientContactMutation(input: unknown) {
  const parsed = clientContactMutationSchema.safeParse(input);
  return parsed.success ? ok(parsed.data) : err('INVALID' as const);
}

/** Only name and kind are required (AC-MD-01); everything else can be filled in later. */
const clientInputSchema = z
  .object({
    name: nameField,
    kind: z.enum(['company', 'person']),
    ice: iceField,
    phone: phoneField,
    contactName: textField(120),
    // Missing preserves a saved value in older callers; an explicit blank clears it.
    billingEmail: emailField,
    billingAddress: z.string().trim().max(500).optional(),
    defaultZoneId: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
    paymentTermsDays: paymentTermsField,
    notes: textField(NOTES_MAX),
    /** Present only when someone with `parties.ice_override` accepts a second client on an existing ICE. */
    iceOverrideReason: reasonField,
  })
  .refine((input) => input.ice === undefined || input.kind === 'company', { path: ['ice'] })
  .refine((input) => !input.billingAddress || input.kind === 'company', { path: ['billingAddress'] });

export type ClientInput = z.infer<typeof clientInputSchema>;

export function parseClientInput(input: unknown): Result<ClientInput, 'INVALID'> {
  const parsed = clientInputSchema.safeParse(input);
  return parsed.success ? ok(parsed.data) : err('INVALID');
}
