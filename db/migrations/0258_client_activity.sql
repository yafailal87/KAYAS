-- The directory returns the IDs of active clients the caller requested. The complete
-- client order register and this batched activity lookup admit the same roles.
CREATE FUNCTION public.working_client_ids(p_clients uuid[], p_today date)
RETURNS TABLE (client_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  -- Exactly one calendar month without activity qualifies as dormant, including month-end.
  v_start date := (p_today - interval '1 month')::date + 1;
  v_start_at timestamptz := v_start::timestamp AT TIME ZONE 'Africa/Casablanca';
  v_end_at timestamptz := (p_today + 1)::timestamp AT TIME ZONE 'Africa/Casablanca';
BEGIN
  PERFORM ctx.require_actor('working_client_ids',
    ARRAY['owner', 'app_admin', 'partner', 'office', 'office_sales', 'office_purchases', 'support']);

  RETURN QUERY
  SELECT c.id
    FROM public.client c
   WHERE c.id = ANY (p_clients)
     AND c.status = 'active'
     AND EXISTS (
       SELECT 1
         FROM public.sales_order o
        WHERE o.client_id = c.id
          AND o.order_date <= p_today
          AND o.reverses_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.sales_order r WHERE r.reverses_id = o.id)
          AND (
            o.order_date >= v_start
            OR EXISTS (
              SELECT 1 FROM public.delivered_load d
               WHERE d.order_id = o.id AND d.delivered_at >= v_start_at AND d.delivered_at < v_end_at
            )
            OR (o.delivery_date >= p_today AND o.volume_l > (
              SELECT coalesce(sum(d.volume_l), 0) FROM public.delivered_load d
               WHERE d.order_id = o.id AND d.delivered_at < v_end_at
            ))
          )
     );
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.working_client_ids(uuid[], date) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.working_client_ids(uuid[], date) TO belgobeton_app;
