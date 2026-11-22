import 'server-only';
import type pg from 'pg';
import { mayOpen } from '@/modules/ledger';
import { can, inRequest, type SessionUser } from '@/modules/platform-security';
import type { ClientDocument } from './client-documents';

type Row = {
  id: string;
  number: string;
  date: string;
  site_ids: string[];
};

const invoiceSiteIds = `array(
  select distinct o.site_id
  from invoice_line l join delivery d on d.id = l.delivery_id
  join sales_order o on o.id = d.order_id
  where l.invoice_id = i.id and o.client_id = $1 and o.site_id is not null
  order by o.site_id
)`;

export async function loadClientDocuments(
  pool: pg.Pool,
  user: SessionUser,
  locale: string,
  clientId: string,
  sites: ReadonlyMap<string, string>,
): Promise<ClientDocument[]> {
  if (!can(user.role, 'documents.read')) return [];
  const office = user.role === 'office' || user.role === 'office_sales';
  return inRequest(pool, user, async (tx) => {
    const documents: ClientDocument[] = [];
    const add = (kind: 'invoice' | 'quote' | 'avoir', rows: Row[]) => {
      for (const row of rows) {
        documents.push({
          key: `${kind}-${row.id}`,
          kind,
          number: row.number,
          date: row.date,
          sites: row.site_ids.flatMap((id) => sites.get(id) ?? []),
          href: `/${locale}/documents/${kind}/${row.id}`,
        });
      }
    };
    if (mayOpen(user.role, 'invoice')) {
      const { rows } = await tx.query<Row>(
        office
          ? `select id, number, to_char(invoice_date, 'YYYY-MM-DD') as date, site_ids
             from public.client_invoice_print_index($1)`
          : `select i.id, i.number, to_char(i.invoice_date, 'YYYY-MM-DD') as date,
                    ${invoiceSiteIds} as site_ids
             from invoice i where i.client_id = $1`,
        [clientId],
      );
      add('invoice', rows);
    }
    if (mayOpen(user.role, 'quote')) {
      const { rows } = await tx.query<Row>(
        `select q.id, q.code as number, to_char(q.quote_date, 'YYYY-MM-DD') as date,
                array(select o.site_id from sales_order o
                      where o.quote_id = q.id and o.client_id = $1 and o.site_id is not null) as site_ids
         from quote q where q.client_id = $1`,
        [clientId],
      );
      add('quote', rows);
    }
    if (mayOpen(user.role, 'avoir')) {
      const { rows } = await tx.query<Row>(
        `select a.id, a.number, to_char(a.avoir_date, 'YYYY-MM-DD') as date,
                array_remove(array[o.site_id], null) as site_ids
         from avoir a
         left join delivery d on d.id = a.delivery_id
         left join sales_order o on o.id = d.order_id and o.client_id = $1
         where a.client_id = $1`,
        [clientId],
      );
      add('avoir', rows);
    }
    return documents;
  });
}
