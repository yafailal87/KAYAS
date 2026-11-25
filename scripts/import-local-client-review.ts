// Imports the prepared local client review, including sites, BLs and invoice references.
// node scripts/import-local-client-review.ts <reprise.json> <application.env> <administration.env>
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { localPilotEnabled } from '../src/lib/local-pilot.ts';
import { localPilotReviewSchema, type LocalPilotReview } from '../src/lib/local-pilot-review.ts';
import { handleHelp } from './cli-help.ts';

handleHelp(import.meta.url);

function validateReview(raw: string): LocalPilotReview {
  const parsed = localPilotReviewSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error('Le fichier de reprise est invalide.');
  const { clients, stats } = parsed.data;
  const uniqueClients = new Set<string>();
  const uniqueDeliveries = new Set<string>();
  const uniqueInvoices = new Set<string>();
  let numberOfSites = 0;
  for (const client of clients) {
    if (uniqueClients.has(client.key)) throw new Error('Doublon parmi les fiches clients.');
    uniqueClients.add(client.key);
    const sites = new Set(client.sites.map((site) => site.key));
    if (sites.size !== client.sites.length) throw new Error('Doublon parmi les chantiers.');
    numberOfSites += sites.size;
    for (const delivery of client.deliveries) {
      const entry = client.plant + ':' + delivery.bl;
      if (uniqueDeliveries.has(entry)) throw new Error('Doublon parmi les BL de la même centrale.');
      if (delivery.siteKey && !sites.has(delivery.siteKey)) throw new Error('Chantier du BL introuvable.');
      if (!delivery.date.startsWith(stats.month + '-')) throw new Error('Un BL est hors période.');
      uniqueDeliveries.add(entry);
    }
    for (const invoice of client.invoices) {
      if (uniqueInvoices.has(invoice.number)) throw new Error('Doublon parmi les factures rattachées.');
      if (!invoice.date.startsWith(stats.month + '-')) throw new Error('Une facture est hors période.');
      uniqueInvoices.add(invoice.number);
    }
  }
  if (
    clients.length !== stats.clients ||
    numberOfSites !== stats.sites ||
    uniqueDeliveries.size !== stats.deliveries ||
    uniqueInvoices.size !== stats.invoices
  ) {
    throw new Error('Les totaux annoncés et les données du lot diffèrent.');
  }
  return parsed.data;
}

async function main() {
  const [input, environment, maintenance] = process.argv.slice(2);
  if (!input || !environment || !maintenance) {
    throw new Error('Fichiers du lot, de l’application et de l’administration requis.');
  }
  const env = parseEnv(readFileSync(environment, 'utf8'));
  const admin = parseEnv(readFileSync(maintenance, 'utf8'));
  if (!localPilotEnabled({ ...env, NODE_ENV: 'development' })) {
    throw new Error('Import réservé à la base dédiée du CRM sur ce Mac.');
  }
  const url = new URL(admin.DATABASE_URL_MIGRATOR ?? '');
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '55432' ||
    url.pathname !== '/kayas_octobre' ||
    !admin.POSTGRES_SUPERUSER_PASSWORD
  ) {
    throw new Error('Connexion administrateur du pilote invalide.');
  }
  url.username = 'postgres';
  url.password = admin.POSTGRES_SUPERUSER_PASSWORD;

  const review = validateReview(readFileSync(input, 'utf8'));
  const json = JSON.stringify(review);
  const digest = createHash('sha256').update(json).digest('hex');
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    const { rows: targets } = await client.query<{ db: string; training: boolean }>(
      'SELECT current_database() AS db, public.training_seeded() AS training',
    );
    if (targets[0]?.db !== 'kayas_octobre' || targets[0].training)
      throw new Error('Base du pilote non reconnue.');
    const { rows: owners } = await client.query<{ id: string }>(
      `SELECT id FROM public."user" WHERE role = 'owner' AND status = 'active'`,
    );
    if (owners.length !== 1) throw new Error('Le compte propriétaire local doit être unique et actif.');
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS local_pilot AUTHORIZATION belgobeton_migrator;
      REVOKE ALL ON SCHEMA local_pilot FROM PUBLIC;
      GRANT USAGE ON SCHEMA local_pilot TO belgobeton_app;
      CREATE TABLE IF NOT EXISTS local_pilot.client_review (
        id int PRIMARY KEY CHECK (id = 1),
        source_hash text NOT NULL,
        payload jsonb NOT NULL
      );
      ALTER TABLE local_pilot.client_review OWNER TO belgobeton_migrator;
      ALTER TABLE local_pilot.client_review ENABLE ROW LEVEL SECURITY;
      ALTER TABLE local_pilot.client_review FORCE ROW LEVEL SECURITY;
      REVOKE ALL ON local_pilot.client_review FROM PUBLIC;
      GRANT SELECT ON local_pilot.client_review TO belgobeton_app;
      DROP POLICY IF EXISTS client_review_read ON local_pilot.client_review;
      CREATE POLICY client_review_read ON local_pilot.client_review FOR SELECT TO belgobeton_app
        USING (ctx.actor_role() IN ('owner', 'app_admin'));
    `);
    const { rows: inserted } = await client.query<{ source_hash: string }>(
      `INSERT INTO local_pilot.client_review (id, source_hash, payload)
       VALUES (1, $1, $2::jsonb) ON CONFLICT (id) DO NOTHING RETURNING source_hash`,
      [digest, json],
    );
    if (inserted.length) {
      await client.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.role', 'owner', true),
                set_config('app.request_id', 'local-pilot-client-review', true)`,
        [owners[0]!.id],
      );
      await client.query(
        `SELECT audit.record('import', 'local_pilot.client_review', $1, NULL, $2::jsonb, 'Lot local de consultation')`,
        [digest, JSON.stringify(review.stats)],
      );
    } else {
      const { rows } = await client.query<{ source_hash: string }>(
        'SELECT source_hash FROM local_pilot.client_review WHERE id = 1',
      );
      if (rows[0]?.source_hash !== digest)
        throw new Error('Un autre lot est déjà présent dans la base locale.');
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({ applied: inserted.length === 1, ...review.stats }));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  const failure = error as { code?: string; name?: string };
  console.error('Lot local refusé (' + (failure.code ?? failure.name ?? 'erreur') + ').');
  process.exitCode = 1;
});
