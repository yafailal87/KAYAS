CREATE TABLE history.archive_client_map (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{32}$'),
  client_id uuid NOT NULL UNIQUE REFERENCES public.client(id)
);
--> statement-breakpoint
ALTER TABLE history.archive_client_map ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE history.archive_client_map FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON history.archive_client_map FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT ON history.archive_client_map TO belgobeton_app;
--> statement-breakpoint
CREATE POLICY archive_client_map_read ON history.archive_client_map FOR SELECT TO belgobeton_app
  USING (ctx.actor_role() IN ('owner', 'app_admin'));
--> statement-breakpoint
CREATE POLICY archive_client_map_insert ON history.archive_client_map FOR INSERT TO belgobeton_app
  WITH CHECK (ctx.actor_role() IN ('owner', 'app_admin') AND ctx.user_id() IS NOT NULL);
--> statement-breakpoint
CREATE TRIGGER archive_client_map_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON history.archive_client_map
  FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_change();
--> statement-breakpoint
SELECT audit.attach('history.archive_client_map');
