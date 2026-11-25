-- These three tables may already exist on an installation upgraded from the local KAYAS import.
CREATE TABLE IF NOT EXISTS history.source_archive (
  id text PRIMARY KEY CHECK (id = source_hash),
  source_hash text NOT NULL UNIQUE CHECK (source_hash ~ '^[0-9a-f]{64}$'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS history.original_blob (
  sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  sealed bytea NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS history.original_file (
  id uuid PRIMARY KEY,
  relative_path text NOT NULL UNIQUE,
  filename text NOT NULL,
  media_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0),
  sha256 text NOT NULL REFERENCES history.original_blob (sha256),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
ALTER TABLE history.source_archive OWNER TO belgobeton_migrator;
--> statement-breakpoint
ALTER TABLE history.original_blob OWNER TO belgobeton_migrator;
--> statement-breakpoint
ALTER TABLE history.original_file OWNER TO belgobeton_migrator;
--> statement-breakpoint
DO $archive$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['source_archive', 'original_blob', 'original_file'] LOOP
    EXECUTE format('ALTER TABLE history.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE history.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON history.%I FROM PUBLIC, belgobeton_app, belgobeton_auth, belgobeton_system', t);
    EXECUTE format('GRANT SELECT ON history.%I TO belgobeton_app', t);
    -- The maintenance identity does not have BYPASSRLS on a managed database.
    EXECUTE format('CREATE POLICY archive_maintenance_read ON history.%I FOR SELECT TO belgobeton_migrator USING (true)', t);
    EXECUTE format('CREATE POLICY archive_maintenance_insert ON history.%I FOR INSERT TO belgobeton_migrator WITH CHECK (true)', t);
    EXECUTE format('CREATE OR REPLACE TRIGGER immutable_row BEFORE UPDATE OR DELETE ON history.%I
                    FOR EACH ROW EXECUTE FUNCTION audit.forbid_change()', t);
    EXECUTE format('CREATE OR REPLACE TRIGGER immutable_table BEFORE TRUNCATE ON history.%I
                    FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_change()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['original_blob', 'original_file'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS owner_read ON history.%I', t);
    EXECUTE format('CREATE POLICY owner_read ON history.%I FOR SELECT TO belgobeton_app
                    USING (ctx.actor_role() = ''owner'')', t);
  END LOOP;
END $archive$;
--> statement-breakpoint
DROP POLICY IF EXISTS source_archive_read ON history.source_archive;
--> statement-breakpoint
CREATE POLICY source_archive_read ON history.source_archive FOR SELECT TO belgobeton_app
  USING (ctx.actor_role() IN ('owner', 'app_admin'));
