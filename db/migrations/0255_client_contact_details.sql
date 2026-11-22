-- Commercial contact details follow the client and site permissions already enforced by RLS.
-- Seal the fields with the same keyring as client phones and site addresses.
ALTER TABLE public.client
  ADD COLUMN billing_email_enc text,
  ADD COLUMN billing_address_enc text,
  ADD COLUMN additional_contacts_enc text,
  ADD CONSTRAINT client_business_billing_address CHECK (kind = 'company' OR billing_address_enc IS NULL);
--> statement-breakpoint
ALTER TABLE public.client_site ADD COLUMN contact_enc text;
--> statement-breakpoint
-- The rotation actor can re-seal only these fields. Both tables already have audit triggers.
GRANT UPDATE (billing_email_enc, billing_address_enc, additional_contacts_enc) ON public.client TO belgobeton_system;
--> statement-breakpoint
GRANT UPDATE (contact_enc) ON public.client_site TO belgobeton_system;
