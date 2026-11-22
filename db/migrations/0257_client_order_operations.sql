-- A client record needs the complete order register for that client. The company-wide
-- order chain limits its results and is still used by its original screen.
CREATE FUNCTION public.client_order_operations(p_client uuid)
RETURNS TABLE (
  id uuid, code text, client_po text, order_date date, delivery_date date,
  site_id uuid, site_label text, type_code text, ordered_l integer, delivered_l bigint, cancelled boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_role text;
BEGIN
  v_role := ctx.require_admitted_actor('client_order_operations');
  -- The client record and the order chain must both be accessible.
  IF v_role NOT IN ('owner', 'app_admin', 'partner', 'office', 'office_sales', 'office_purchases', 'support') THEN
    RAISE EXCEPTION 'client_order_operations: not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT o.id, o.code, x.client_po, o.order_date, o.delivery_date, s.id, s.label, t.code, o.volume_l,
         coalesce((SELECT sum(d.volume_l) FROM public.delivered_load d WHERE d.order_id = o.id), 0),
         EXISTS (SELECT 1 FROM public.sales_order r WHERE r.reverses_id = o.id)
    FROM public.sales_order o
    JOIN public.concrete_type t ON t.id = o.concrete_type_id
    LEFT JOIN public.client_site s ON s.id = o.site_id AND s.client_id = o.client_id
    LEFT JOIN public.order_extra x ON x.order_id = o.id
   WHERE o.client_id = p_client AND o.reverses_id IS NULL
   ORDER BY o.delivery_date DESC, o.code DESC;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.client_order_operations(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.client_order_operations(uuid) TO belgobeton_app;
