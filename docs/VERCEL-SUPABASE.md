# KAYAS sur Vercel et Supabase

Vercel exécute le CRM Next.js. Supabase fournit PostgreSQL, le stockage privé et le déclenchement des tâches planifiées. Les comptes CRM se connectent avec Better Auth et conservent la double authentification et les permissions métier.

## 1. Préparer les projets

1. Dans le compte Vercel retenu pour KAYAS, créer un projet Next.js depuis le dépôt privé `yafailal87/KAYAS` avec Node.js 24 et `ENABLE_EXPERIMENTAL_COREPACK=1`. Utiliser le répertoire qui contient `package.json`. `vercel.json` lance la compilation de production avec Webpack. Vercel fournit les variables système `VERCEL` et `VERCEL_ENV`.
2. Créer un projet Supabase dédié au CRM, avec une région compatible avec le déploiement retenu. Désactiver **Data API** et **Automatically expose new tables** dans les paramètres de l'API. Activer l'obligation de connexion PostgreSQL avec SSL et récupérer le certificat CA si nécessaire.
3. Dans Storage, créer un bucket **privé**, par exemple `kayas-files`. Autoriser `application/octet-stream` et des fichiers d'au moins 9 Mio afin de couvrir les pièces chiffrées.
4. Configurer une URL HTTPS stable pour le CRM. Pour une démo factice, utiliser `REAL_DATA=false` et des comptes dédiés. Une prévisualisation utilise également une base de démo réservée à cet usage.

La formule Hobby de Vercel est réservée à l'usage personnel ou non commercial. Confirmer auprès des prestataires le plan, la région et les conditions de traitement avant d'importer la base réelle. [Conditions Vercel](https://vercel.com/legal/terms#4-hobby-plan) · [Connexion Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 2. Configurer les variables

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL_APP` | URL du pooler **Transaction** avec l'identifiant `belgobeton_app.<project-ref>` |
| `DATABASE_URL_AUTH` | Même pooler, identifiant `belgobeton_auth.<project-ref>` |
| `DATABASE_URL_SYSTEM` | Même pooler, identifiant `belgobeton_system.<project-ref>` |
| `KAYAS_DATABASE_CA` | Certificat CA PostgreSQL au format PEM si la connexion l'exige. Les retours à la ligne peuvent être saisis sous la forme littérale `\n`. |
| `APP_BASE_URL` | L'origine HTTPS exacte du CRM, par exemple `https://crm.example.com` |
| `APP_ENV` | `production` |
| `AUTH_SECRET` | Secret aléatoire d'au moins 32 caractères |
| `FIELD_ENCRYPTION_KEYS`, `RECOVERY_CODES_KEYS` | Chacun a sa propre clé de 32 octets encodée en base64, au format `1:<clé>` |
| `LOOKUP_HMAC_KEY` | Une autre clé de 32 octets encodée en base64 |
| `BACKUP_AGE_RECIPIENT` | Clé publique age commençant par `age1` |
| `SUPABASE_URL` | Origine HTTPS du projet Supabase |
| `SUPABASE_SECRET_KEY` | Clé secrète Supabase réservée au serveur |
| `SUPABASE_FILE_BUCKET` | Nom du bucket privé |
| `CRON_SECRET` | Secret aléatoire d'au moins 32 caractères, également dans Supabase Vault pour les tâches planifiées |
| `REAL_DATA`, `FIRST_BOOT` | Voir le premier démarrage ci-dessous |

Configurer les modules autorisés pour l'instance avec leurs variables de fonctionnalité, dont `DOCUMENTS_V1_ENABLED`, `CANCELLATIONS_ENABLED`, `NOTIFICATIONS_ENABLED` et `FINANCE_ENABLED`. La finance requiert aussi son activation en base et la vérification renforcée prévue dans le CRM.

Le panneau **Connect** de Supabase fournit les hôtes, ports et la référence du projet. Remplacer l'utilisateur PostgreSQL et le mot de passe dans chaque URL en conservant l'hôte et le nom de base du projet. Générer des mots de passe distincts avec `openssl rand -hex 24` et les clés de chiffrement avec `openssl rand -base64 32`. Sous Vercel, PostgreSQL vérifie le certificat et le nom d'hôte.

Sur le poste de maintenance, créer `.env.hosted.ops` avec des droits de lecture privés. Y inclure les variables serveur nécessaires à la maintenance, ainsi que les valeurs ci-dessous. Les fichiers `.env*` sont exclus de l'envoi CLI.

| Variable de maintenance | Valeur |
| --- | --- |
| `KAYAS_DATABASE_TLS` | `true` pour vérifier TLS aussi sur le poste de maintenance |
| `DATABASE_URL_HOSTED_ADMIN` | URL **Direct** ou **Session** de Supabase, login administratif `postgres` |
| `DATABASE_URL_MIGRATOR` | URL **Direct** ou **Session**, login `belgobeton_migrator` avec son propre mot de passe |

Sur le pooler **Session**, ajouter `.<project-ref>` au login. Le port de transaction `6543` est réservé aux connexions d'exécution. Les variables d'administration, migration, sauvegarde et amorçage restent sur le poste de maintenance.

## 3. Créer la base du CRM et ouvrir la première session

```bash
pnpm db:bootstrap:hosted
node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/db-migrate.ts
node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/db-hosted-verify.ts
node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/hosted-files.ts verify
node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/create-owner.ts
```

Le bootstrap travaille sur la base dédiée créée par Supabase. Il crée les comptes SQL séparés et vérifie que les rôles de la Data API n'ont pas accès au schéma du CRM. Les migrations s'exécutent ensuite depuis le poste de maintenance. Pour une nouvelle version, appliquer les migrations puis vérifier le déploiement avec `/api/health/ready`.

Pour la base réelle, lancer la première version avec `REAL_DATA=true` et `FIRST_BOOT=true` sur une base métier vide. Le propriétaire se connecte, inscrit son second facteur et complète la liste de sécurité avec les preuves du déploiement réel, dont celle d'une restauration. Une fois la liste validée, retirer `FIRST_BOOT` et redéployer avant d'introduire les données. Les [conditions de mise en service](REAL-DATA-GATES.md) couvrent aussi la déclaration, le fournisseur et le lieu du traitement.

## 4. Tâches planifiées

Activer **Supabase Cron** et `pg_net`. Dans Vault, créer `kayas_base_url` (l'origine HTTPS sans barre finale) et `kayas_cron_secret` (la valeur de `CRON_SECRET`). Depuis le SQL Editor du projet, planifier l'appel de production.

```sql
select cron.schedule('kayas-tick', '*/5 * * * *', $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'kayas_base_url')
           || '/api/cron/tick',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'kayas_cron_secret')
    ),
    timeout_milliseconds := 60000
  )
$$);
```

Le CRM applique le calendrier de Casablanca et les paramètres existants. Vérifier que les trois comptes SQL du CRM ne peuvent pas lire `vault.decrypted_secrets`, `net.http_request_queue` et `net._http_response`. Vérifier le retour HTTP et l'exécution d'une tâche attendue. [Isolation des rôles Supabase](https://supabase.com/kb/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted-ddaa1c)

## 5. Sauvegarder et tester la restauration

Créer le compte `belgobeton_backup` depuis l'administration PostgreSQL, hors du projet Vercel. Saisir son mot de passe via `\password belgobeton_backup` dans psql, puis lui accorder la connexion à la base dédiée.

```sql
create role belgobeton_backup nologin bypassrls;
alter role belgobeton_backup set default_transaction_read_only = on;
-- Après la saisie privée du mot de passe dans psql
alter role belgobeton_backup login;
grant connect on database postgres to belgobeton_backup;
```

Après chaque migration, exécuter ces droits avec le compte qui possède les objets.

```sql
grant usage on schema public, ctx, audit, finance, history, drizzle to belgobeton_backup;
grant select on all tables in schema public, ctx, audit, finance, history, drizzle to belgobeton_backup;
grant select on all sequences in schema public, ctx, audit, finance, history, drizzle to belgobeton_backup;
```

Sur le poste de sauvegarde, exporter les objets chiffrés du bucket dans un répertoire local privé, puis pointer `FILE_STORE_DIR` vers ce répertoire dans `.env.hosted.backup`. Ce fichier contient aussi `DATABASE_URL_BACKUP` (connexion directe ou Session du compte dédié), `BACKUP_AGE_RECIPIENT` et le CA éventuel. Utiliser `age` et des outils PostgreSQL au moins aussi récents que la base hébergée.

```bash
node --env-file=.env.hosted.ops --import ./scripts/register-ts-paths.mjs scripts/hosted-files.ts export <répertoire>
pnpm backup --hosted
pnpm backup:restore-test --hosted <manifeste>
pnpm checklist:record-restore --hosted <rapport.json>
```

Signer la réception du jeu de sauvegarde avec les outils existants. Pour le test de restauration dans le PostgreSQL local, configurer `.env.hosted.restore` avec `BACKUP_RESTORE_ADMIN_URL`, la clé age privée, les clés de chiffrement et les clés de signature du rapport. Enregistrer le rapport signé avec `DATABASE_URL_SYSTEM` et `BACKUP_SIGNING_PUBLIC_KEY_FILE` dans l'environnement de maintenance. Tester la base et les pièces ensemble avant la mise en service. Pour restaurer les objets d'une sauvegarde autorisée, utiliser `scripts/hosted-files.ts import <répertoire>` avec un bucket de récupération dédié. [Sauvegarde Supabase et RLS](https://supabase.com/kb/troubleshooting/pg_dump-fails-with-query-would-be-affected-by-row-level-security-policy-1d5783)

## 6. Transférer l'historique KAYAS

Une fois l'installation et les contrôles d'accès terminés, vérifier les archives dans la base locale, puis copier le lot approuvé vers la référence du projet Supabase.

```bash
pnpm archive:kayas --check <application-locale.env> <administration-locale.env>
pnpm archive:kayas --copy <application-locale.env> <administration-locale.env> <project-ref>
```

La copie conserve les références et l'état de rapprochement des documents. Le transfert vérifie l'empreinte et chiffre les originaux pour le projet destinataire. Les comptes sont créés dans le CRM hébergé selon leurs rôles. Les droits propres au portail client font l'objet d'un développement séparé.

Lors d'une rotation des clés, garder celles de l'historique dans le trousseau tant que les originaux en ont besoin. La rotation courante des pièces jointes et des champs métier ne couvre pas les originaux historiques.

## 7. Vérifier le déploiement

- Vérifier la réponse `{"status":"ready"}` sur `/api/health/ready`, la redirection vers la connexion et l'enrôlement du propriétaire.
- Avec des comptes distincts, vérifier l'accès aux écrans métier, l'impossibilité pour un autre rôle de lire un original réservé au propriétaire et l'impossibilité de changer de rôle depuis l'interface hébergée.
- Vérifier une commande, son BL, sa facturation, une pièce jointe supérieure à 4,5 Mo et la conservation des données après un redéploiement.
- En production, vérifier un client représentatif avec ses chantiers, BL, factures, mentions de règlement et documents. Comparer les volumes importés, les liens et l'intégrité des pièces avec la source.

## Archives publiques KAYAS

La production Vercel peut servir le tableau de bord et les fiches clients de l’archive sans compte. Ce mode ouvre la consultation des chantiers, livraisons, pièces commerciales, mentions de règlement et originaux importés. Les formulaires métier et l’administration sont réservés au déploiement authentifié.

Pour activer ce mode sur la cible de production, renseigner `KAYAS_PUBLIC_ARCHIVE=true`, `REAL_DATA=true`, `FIRST_BOOT=false` et `DATABASE_URL_PUBLIC_ARCHIVE`. Cette dernière variable contient la connexion du rôle `belgobeton_public_archive` au même projet Supabase, avec SELECT sur `history.source_archive`, `history.original_file` et `history.original_blob`. Les politiques RLS accordent la lecture de ces trois tables à ce rôle.

Vérifier que le domaine ouvre la page principale et que `/clients` et un original fonctionnent dans une session sans cookie. Vérifier aussi que les écritures et les routes d’administration sont refusées. Retirer `KAYAS_PUBLIC_ARCHIVE` et redéployer pour retrouver le parcours authentifié et ses contrôles de démarrage.
