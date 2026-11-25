// Consolidates the prepared delivery and sales data into one KAYAS history file.
// node scripts/consolidate-kayas-history.ts <livraisons.json> <ventes.json> <sortie.json> [reprise-octobre.json]
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import {
  kayasClientReferenceSchema,
  kayasDeliverySchema,
  kayasDocumentSchema,
  kayasHistorySchema,
  kayasSiteReferenceSchema,
  type KayasHistory,
  type KayasHistoryClient,
  type KayasHistoryDocument,
} from '../src/lib/kayas-history.ts';
import { localPilotReviewSchema, type LocalPilotReview } from '../src/lib/local-pilot-review.ts';
import { handleHelp } from './cli-help.ts';

handleHelp(import.meta.url);

const count = z.int().nonnegative();
const kinds = ['quote', 'order', 'invoice', 'payment'] as const;
const siteInput = kayasSiteReferenceSchema.extend({ client: z.string().min(1).nullable().optional() });
const deliveryInput = z.object({
  clients: z.array(kayasClientReferenceSchema),
  sites: z.array(siteInput),
  deliveries: z.array(kayasDeliverySchema),
  stats: z.object({ clients: count, sites: count, deliveries: count }),
});
const salesInput = z.object({
  documents: z.array(kayasDocumentSchema),
  stats: z.object({ documents: z.partialRecord(z.enum(kinds), count) }),
});

type Client = KayasHistoryClient;
type Delivery = z.infer<typeof kayasDeliverySchema>;
type Site = Client['sites'][number];
type Plant = Client['plant'];

class InvalidArchive extends Error {}

const key = (...parts: string[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
const exactName = (value: string) => value.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

// Keeps the October URL for a reference code or an identical source-only name.
const clientKey = (plant: Plant, code: string | null, name = '') =>
  code ? key(plant, 'code', code) : key(plant, 'name', octoberNameKey(name));

function octoberNameKey(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function assertUnique<T>(rows: T[], identity: (row: T) => string, message: string) {
  if (new Set(rows.map(identity)).size !== rows.length) throw new InvalidArchive(message);
}

function invoiceEvidenceKey(number: string, date: string, amountCentimes: number) {
  const reference = /^KA0?26[ .\/-]*(\d+)[ .\/-]*(BIS|TER)?$/i.exec(number);
  if (!reference) return undefined;
  return JSON.stringify([
    reference[1]!.replace(/^0+(?=\d)/, ''),
    reference[2]?.toUpperCase() ?? '',
    date,
    amountCentimes,
  ]);
}

function invoiceFiscalAlias(doc: KayasHistoryDocument) {
  if (
    doc.kind === 'invoice' &&
    doc.confirmed &&
    doc.client &&
    doc.fiscalId &&
    /^\d{5,15}$/.test(doc.fiscalId)
  ) {
    return JSON.stringify([exactName(doc.client), doc.fiscalId]);
  }
}

function buildHistory(
  delivery: z.infer<typeof deliveryInput>,
  sales: z.infer<typeof salesInput>,
  october: LocalPilotReview | undefined,
): KayasHistory {
  if (
    delivery.stats.clients !== delivery.clients.length ||
    delivery.stats.sites !== delivery.sites.length ||
    delivery.stats.deliveries !== delivery.deliveries.length
  ) {
    throw new InvalidArchive('Les totaux des registres centraux diffèrent des lignes extraites.');
  }
  for (const kind of kinds) {
    if ((sales.stats.documents[kind] ?? 0) !== sales.documents.filter((doc) => doc.kind === kind).length) {
      throw new InvalidArchive('Les totaux des pièces commerciales diffèrent des lignes extraites.');
    }
  }
  assertUnique(
    delivery.clients,
    ({ plant, code }) => key(plant, code),
    'Code client répété dans une centrale.',
  );
  assertUnique(
    delivery.sites,
    ({ source, plant, clientCode, code, name }) =>
      clientCode ? key(plant, clientCode, code) : key(plant, source ?? '', code, name),
    'Chantier répété chez le même client.',
  );
  assertUnique(
    delivery.deliveries,
    ({ plant, bl }) => key(plant, bl),
    'Numéro de BL répété dans une centrale.',
  );
  assertUnique(sales.documents, ({ kind, source }) => key(kind, source), 'Source de pièce répétée.');

  const clients = new Map<string, Client>();
  const aliases = new Map<string, Set<Client>>();
  const unassignedSites: KayasHistory['unassignedSites'] = [];
  const unassignedDeliveries: Delivery[] = [];
  const unmatched: KayasHistoryDocument[] = [];
  const reviewedInvoices = new Map<string, Set<string>>();
  for (const client of october?.clients ?? []) {
    for (const invoice of client.invoices) {
      if (!invoice.date.startsWith('2026-10-')) throw new InvalidArchive('Facture de revue hors d’octobre.');
      const evidence = invoiceEvidenceKey(invoice.number, invoice.date, invoice.amountCentimes);
      if (!evidence) continue;
      const identities = reviewedInvoices.get(evidence) ?? new Set<string>();
      identities.add(client.key);
      reviewedInvoices.set(evidence, identities);
    }
  }

  function rememberName(client: Client, name: string | null | undefined) {
    if (!name) return;
    const normalized = exactName(name);
    const matches = aliases.get(normalized) ?? new Set<Client>();
    matches.add(client);
    aliases.set(normalized, matches);
  }

  function clientsNamed(name: string, plant?: Plant | null): Client[] {
    return [...(aliases.get(exactName(name)) ?? [])].filter((client) => !plant || client.plant === plant);
  }

  function sourceClient(plant: Plant, code: string | null, name: string, source: string) {
    let id = clientKey(plant, code, name);
    let existing = clients.get(id);
    // A punctuation/accent collision in a legacy URL does not make these two names aliases.
    if (existing && !code && exactName(existing.name) !== exactName(name)) {
      id = key(plant, 'source-name', exactName(name));
      existing = clients.get(id);
    }
    if (existing) return existing;
    const created: Client = {
      key: id,
      plant,
      code,
      name,
      source,
      provisional: true,
      sites: [],
      deliveries: [],
      documents: [],
    };
    clients.set(id, created);
    rememberName(created, name);
    return created;
  }

  for (const reference of delivery.clients) {
    const client: Client = {
      ...reference,
      key: clientKey(reference.plant, reference.code),
      provisional: false,
      sites: [],
      deliveries: [],
      documents: [],
    };
    clients.set(client.key, client);
    rememberName(client, reference.name);
  }

  for (const row of [...delivery.sites, ...delivery.deliveries]) {
    if (row.clientCode) {
      const client = clients.get(clientKey(row.plant, row.clientCode));
      if (client) rememberName(client, row.client);
    }
  }

  function findDeliveryClient(
    plant: Plant,
    code: string | null,
    name: string | null | undefined,
    source?: string | null,
  ) {
    if (code) {
      const reference = clients.get(clientKey(plant, code));
      if (reference) return reference;
    } else if (name) {
      const matches = clientsNamed(name, plant);
      if (matches.length === 1) return matches[0];
    }
    return name && source ? sourceClient(plant, code, name, source) : undefined;
  }

  function siteKey(client: Client, code: string | null, name: string) {
    return key(client.key, code ?? '', octoberNameKey(name));
  }

  for (const row of delivery.sites) {
    const { clientCode, client: name, ...site } = row;
    const owner = findDeliveryClient(row.plant, clientCode, name, site.source);
    if (owner) owner.sites.push({ ...site, key: siteKey(owner, site.code, site.name) });
    else unassignedSites.push({ ...site, clientCode });
  }

  for (const row of delivery.deliveries) {
    const client = findDeliveryClient(row.plant, row.clientCode, row.client, row.source);
    if (!client) {
      unassignedDeliveries.push(row);
      continue;
    }
    client.deliveries.push(row);
    if (!row.site) continue;
    const existing = client.sites.some((site) =>
      row.siteCode ? site.code === row.siteCode : exactName(site.name) === exactName(row.site!),
    );
    if (!existing) {
      const siteId = siteKey(client, row.siteCode, row.site);
      const derived: Site = {
        key: client.sites.some((site) => site.key === siteId)
          ? key(client.key, 'source-site', exactName(row.site))
          : siteId,
        plant: row.plant,
        code: row.siteCode,
        name: row.site,
        source: row.source,
      };
      client.sites.push(derived);
    }
  }

  function allowsReviewedClient(doc: KayasHistoryDocument, client: Client) {
    return (
      (!doc.plant || doc.plant === client.plant) &&
      (!doc.clientCode || doc.clientCode === client.code) &&
      (!client.ice || !doc.fiscalId || !/^[0-9]{15}$/.test(doc.fiscalId) || doc.fiscalId === client.ice)
    );
  }

  function reviewedInvoiceClient(doc: KayasHistoryDocument, matches: Client[]) {
    if (doc.kind !== 'invoice' || !doc.confirmed || !doc.number || !doc.date || doc.amountCentimes === null)
      return;
    const evidence = invoiceEvidenceKey(doc.number, doc.date, doc.amountCentimes);
    const identities = evidence ? reviewedInvoices.get(evidence) : undefined;
    if (!identities || identities.size !== 1) return;
    const client = clients.get([...identities][0]!);
    if (!client || !allowsReviewedClient(doc, client)) return;
    if (matches.length > 0 && !matches.includes(client)) return;
    return client;
  }

  function documentClientByCode(doc: KayasHistoryDocument) {
    return doc.plant && doc.clientCode ? clients.get(clientKey(doc.plant, doc.clientCode)) : undefined;
  }

  const reviewedLinks = new Map<KayasHistoryDocument, Client>();
  const fiscalAliasOwners = new Map<string, { anchored: boolean; owners: Set<Client> }>();
  for (const doc of sales.documents) {
    if (doc.kind !== 'invoice' || !doc.client || doc.supplier) continue;
    const byCode = documentClientByCode(doc);
    const matches = clientsNamed(doc.client, doc.plant);
    const reviewed = reviewedInvoiceClient(doc, matches);
    if (reviewed && (!byCode || byCode === reviewed)) reviewedLinks.set(doc, reviewed);

    const alias = invoiceFiscalAlias(doc);
    if (!alias) continue;
    const parties = fiscalAliasOwners.get(alias) ?? { anchored: false, owners: new Set<Client>() };
    for (const match of matches) parties.owners.add(match);
    if (byCode) parties.owners.add(byCode);
    if (reviewed && reviewedLinks.has(doc)) {
      parties.owners.add(reviewed);
      parties.anchored = true;
    }
    fiscalAliasOwners.set(alias, parties);
  }

  function clientForFiscalAlias(doc: KayasHistoryDocument) {
    const alias = invoiceFiscalAlias(doc);
    const matching = alias ? fiscalAliasOwners.get(alias) : undefined;
    if (!matching?.anchored || matching.owners.size !== 1) return;
    const owner = [...matching.owners][0]!;
    return allowsReviewedClient(doc, owner) ? owner : undefined;
  }

  for (const doc of sales.documents) {
    if (!doc.client || doc.supplier) {
      unmatched.push(doc);
      continue;
    }
    const byCode = documentClientByCode(doc);
    const matches = clientsNamed(doc.client, doc.plant);
    const match = byCode ?? (matches.length === 1 ? matches[0] : undefined);
    const reviewed = reviewedLinks.get(doc);
    const fiscalAlias = matches.length === 0 ? clientForFiscalAlias(doc) : undefined;
    if (match && (!doc.plant || !doc.clientCode || match.code === doc.clientCode)) {
      match.documents.push(doc);
    } else if (reviewed) {
      reviewed.documents.push({ ...doc, basis: 'october-verified-reference' });
    } else if (fiscalAlias) {
      fiscalAlias.documents.push({ ...doc, basis: 'october-verified-fiscal-alias' });
    } else if (doc.plant && matches.length === 0) {
      sourceClient(doc.plant, doc.clientCode, doc.client, doc.source).documents.push(doc);
    } else unmatched.push(doc);
  }

  const ordered = [...clients.values()].sort(
    (a, b) => a.name.localeCompare(b.name, 'fr') || a.key.localeCompare(b.key),
  );
  const dated = [
    ...delivery.deliveries.map(({ date }) => date),
    ...sales.documents.flatMap(({ date }) => (date ? [date] : [])),
  ].sort();
  if (dated.length === 0 || dated.some((date) => !date.startsWith('2026-'))) {
    throw new InvalidArchive('Archive vide ou date hors de 2026.');
  }
  for (const client of ordered) {
    assertUnique(client.sites, ({ key }) => key, 'Identifiants de chantiers répétés dans une fiche.');
    client.sites.sort((a, b) => a.name.localeCompare(b.name, 'fr') || a.key.localeCompare(b.key));
    client.deliveries.sort(
      (a, b) => b.date.localeCompare(a.date) || a.bl.localeCompare(b.bl, 'fr', { numeric: true }),
    );
    client.documents.sort(
      (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.source.localeCompare(b.source),
    );
  }
  const finalDeliveries = [...unassignedDeliveries, ...ordered.flatMap((client) => client.deliveries)];
  const attachedDocuments = ordered.flatMap((client) => client.documents);
  const finalDocuments = [...unmatched, ...attachedDocuments];
  if (
    finalDeliveries.length !== delivery.deliveries.length ||
    finalDocuments.length !== sales.documents.length
  ) {
    throw new InvalidArchive('Une ligne extraite est absente de l’archive consolidée.');
  }
  assertUnique(finalDeliveries, ({ plant, bl }) => key(plant, bl), 'BL affecté plusieurs fois.');
  assertUnique(finalDocuments, ({ kind, source }) => key(kind, source), 'Pièce affectée plusieurs fois.');

  return {
    clients: ordered,
    unmatched,
    unassignedDeliveries,
    unassignedSites,
    stats: {
      from: dated[0]!,
      to: dated.at(-1)!,
      clients: ordered.length,
      sites: unassignedSites.length + ordered.reduce((total, client) => total + client.sites.length, 0),
      deliveries: finalDeliveries.length,
      quotes: finalDocuments.filter(({ kind }) => kind === 'quote').length,
      orders: finalDocuments.filter(({ kind }) => kind === 'order').length,
      invoices: finalDocuments.filter(({ kind }) => kind === 'invoice').length,
      payments: finalDocuments.filter(({ kind }) => kind === 'payment').length,
      confirmedPayments: finalDocuments.filter(({ kind, confirmed }) => kind === 'payment' && confirmed)
        .length,
      unresolvedInvoices:
        unmatched.filter(({ kind }) => kind === 'invoice').length +
        attachedDocuments.filter(({ kind, confirmed }) => kind === 'invoice' && !confirmed).length,
    },
  };
}

function main() {
  const [deliveryPath, salesPath, output, octoberPath] = process.argv.slice(2);
  if (!deliveryPath || !salesPath || !output) {
    throw new InvalidArchive('Fichiers des centrales, des ventes et de destination requis.');
  }
  const destination = lstatSync(dirname(output));
  if (!destination.isDirectory() || (destination.mode & 0o077) !== 0) {
    throw new InvalidArchive('Le dossier de destination doit être privé.');
  }
  const delivery = deliveryInput.safeParse(JSON.parse(readFileSync(deliveryPath, 'utf8')));
  const sales = salesInput.safeParse(JSON.parse(readFileSync(salesPath, 'utf8')));
  if (!delivery.success || !sales.success) throw new InvalidArchive('Fichiers sources au format inattendu.');
  const october = octoberPath
    ? localPilotReviewSchema.safeParse(JSON.parse(readFileSync(octoberPath, 'utf8')))
    : undefined;
  if (october && (!october.success || october.data.stats.month !== '2026-10')) {
    throw new InvalidArchive('Fichier de revue d’octobre au format inattendu.');
  }
  const parsed = kayasHistorySchema.safeParse(buildHistory(delivery.data, sales.data, october?.data));
  if (!parsed.success) throw new InvalidArchive('Archive consolidée au format inattendu.');
  writeFileSync(output, `${JSON.stringify(parsed.data)}\n`, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(parsed.data.stats));
}

try {
  main();
} catch (error) {
  console.error(error instanceof InvalidArchive ? error.message : 'Consolidation interrompue.');
  process.exitCode = 1;
}
