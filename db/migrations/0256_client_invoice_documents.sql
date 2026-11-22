-- The existing office invoice print index is company-wide and capped. The client
-- tab needs exact client membership through renames and a site filter, without amounts.
CREATE FUNCTION public.client_invoice_print_index(p_client uuid)
RETURNS TABLE (id uuid, number text, invoice_date date, site_ids uuid[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_role text;
BEGIN
  v_role := ctx.require_admitted_actor('client_invoice_print_index');
  IF v_role NOT IN ('office', 'office_sales') THEN
    RAISE EXCEPTION 'client_invoice_print_index: not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT i.id, i.number, i.invoice_date,
         ARRAY(
           SELECT DISTINCT o.site_id
           FROM public.invoice_line l
           JOIN public.delivery d ON d.id = l.delivery_id
           JOIN public.sales_order o ON o.id = d.order_id
           WHERE l.invoice_id = i.id AND o.client_id = p_client AND o.site_id IS NOT NULL
           ORDER BY o.site_id
         )
  FROM public.invoice i
  WHERE i.client_id = p_client;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.client_invoice_print_index(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.client_invoice_print_index(uuid) TO belgobeton_app;
